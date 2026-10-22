/**
 * Phase 4E-2B Approach A1 — P0/P1/T Authorization State Machine (v2 — Hardened)
 *
 * CRITICAL DESIGN DISCLAIMER:
 * ============================================================
 * This module is a LIFECYCLE MODEL, not an owner-authentication authority.
 *
 * Caller-supplied approval objects (ownerApproved, authorizationDocRef) are
 * structural placeholders that model the expected authorization workflow.
 * They CANNOT authenticate a real owner signature, verify a cryptographic
 * token, or authorize live operational PostgreSQL actions.
 *
 * Any code running in the same Node.js process can construct conforming
 * payload objects. This module provides structural gating (P0 cannot authorize
 * P1; P1 cannot authorize T; BLOCKED and UNKNOWN_OUTCOME are terminal) but
 * NOT non-repudiation or cryptographic identity verification.
 * ============================================================
 *
 * STRICT SAFETY BOUNDARY:
 * - Deterministic pure state transitions.
 * - All external state is accepted via explicit structured inputs only.
 * - Unknown actions always transition to BLOCKED (fail-closed default).
 * - BLOCKED and UNKNOWN_OUTCOME are terminal; they cannot re-enter active states
 *   No recovery path is implemented.
 * - Terminal states (T_COMPLETED, UNKNOWN_OUTCOME, BLOCKED) refuse further
 *   progression-type events.
 * - Approval flags are derived only from validated transitions; they cannot be
 *   injected directly by supplying a pre-built state object.
 */

'use strict';

const policy = require('./refresh-family-a1-policy.cjs');
// Process-local provenance for this simulation, NOT owner authentication.
const issuedStates = new WeakSet();
function issued(state) {
  state.authenticatedOwnerApproval = false;
  state.operationalExecutionAllowed = false;
  state.scope = 'OFFLINE_SIMULATION_ONLY';
  const frozen = Object.freeze(state);
  issuedStates.add(frozen);
  return frozen;
}

const STATES = Object.freeze({
  UNINITIALIZED: 'UNINITIALIZED',
  P0_REVIEW_REQUIRED: 'P0_REVIEW_REQUIRED',
  P0_AUTHORIZED: 'P0_AUTHORIZED',
  P0_IN_PROGRESS: 'P0_IN_PROGRESS',
  P0_COMPLETED_UNVERIFIED: 'P0_COMPLETED_UNVERIFIED',
  P0_IDENTITY_PINNED: 'P0_IDENTITY_PINNED',
  P1_REVIEW_REQUIRED: 'P1_REVIEW_REQUIRED',
  P1_AUTHORIZED: 'P1_AUTHORIZED',
  P1_IN_PROGRESS: 'P1_IN_PROGRESS',
  P1_COMPLETED_UNVERIFIED: 'P1_COMPLETED_UNVERIFIED',
  P1_VERIFIED: 'P1_VERIFIED',
  T_REVIEW_REQUIRED: 'T_REVIEW_REQUIRED',
  T_AUTHORIZED: 'T_AUTHORIZED',
  T_IN_PROGRESS: 'T_IN_PROGRESS',
  T_COMPLETED: 'T_COMPLETED',
  UNKNOWN_OUTCOME: 'UNKNOWN_OUTCOME',
  BLOCKED: 'BLOCKED'
});

const VALID_STATES = new Set(Object.values(STATES));

// Terminal states that must not be progressed through ordinary actions.
const TERMINAL_STATES = Object.freeze({
  has(value) { return value === STATES.T_COMPLETED || value === STATES.UNKNOWN_OUTCOME || value === STATES.BLOCKED; }
});

function createInitialState() {
  return issued({
    currentState: STATES.UNINITIALIZED,
    p0Approved: false,
    p1Approved: false,
    tApproved: false,
    pinnedSystemIdentifier: null,
    history: Object.freeze([])
  });
}

/**
 * Safely extract a named own-property from a payload without triggering getters
 * or descending the prototype chain.
 */
function safeGet(payload, key) {
  try {
    if (payload === null || payload === undefined) return undefined;
    if (typeof payload !== 'object') return undefined;
    const desc = Object.getOwnPropertyDescriptor(payload, key);
    if (!desc) return undefined;
    // Reject accessor properties — do not invoke getters.
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return undefined; // treat accessor as absent
    }
    return desc.value;
  } catch (_) {
    return undefined;
  }
}

/**
 * Validate that the provided state object was produced by this module, not
 * forged by a caller. We cannot guarantee this cryptographically, but we can
 * reject obviously malformed or inconsistent structures.
 *
 * Returns { valid: boolean, reason?: string }.
 */
function validateStateObject(state) {
  if (!state || typeof state !== 'object') {
    return { valid: false, reason: 'State is not an object' };
  }
  const copy = policy.snapshotRecord(state);
  if (!copy) return { valid: false, reason: 'Invalid state structure' };
  const currentState = safeGet(copy, 'currentState');
  if (!VALID_STATES.has(currentState)) {
    return { valid: false, reason: 'Unknown state value' };
  }

  // Consistency checks: approval flags should align with reachable states.
  const p0 = safeGet(state, 'p0Approved');
  const p1 = safeGet(state, 'p1Approved');
  const t  = safeGet(state, 'tApproved');
  const pin = safeGet(state, 'pinnedSystemIdentifier');

  if (typeof p0 !== 'boolean' || typeof p1 !== 'boolean' || typeof t !== 'boolean') {
    return { valid: false, reason: 'Approval flags must be boolean' };
  }
  // p1 approved requires p0 approved.
  if (p1 && !p0) {
    return { valid: false, reason: 'Inconsistent state: p1Approved without p0Approved' };
  }
  // t approved requires both p0 and p1.
  if (t && (!p0 || !p1)) {
    return { valid: false, reason: 'Inconsistent state: tApproved without p0Approved and p1Approved' };
  }
  // pinnedSystemIdentifier must be null or a non-empty string.
  if (pin !== null && (typeof pin !== 'string' || pin.trim() === '')) {
    return { valid: false, reason: 'pinnedSystemIdentifier must be null or a non-empty string' };
  }
  if (!issuedStates.has(state)) return { valid: false, reason: 'State was not issued by this offline model' };
  return { valid: true, authenticatedOwnerApproval: false, operationalExecutionAllowed: false };
}

function transition(state, action, payload) {
  try {
    if (typeof action !== 'string' || action.length > 64) return blocked();
    const copy = payload === undefined ? Object.freeze({}) : policy.snapshotRecord(payload);
    if (!copy) return blocked();
    return transitionModel(state, action, copy);
  } catch (_) {
    return blocked();
  }
}

function blocked() {
  return issued({ currentState: STATES.BLOCKED, p0Approved: false,
    p1Approved: false, tApproved: false, pinnedSystemIdentifier: null,
    history: Object.freeze([]) });
}

function transitionModel(state, action, payload) {
  // Validate the incoming state object; fall back to BLOCKED on malformed input.
  const validation = validateStateObject(state);
  if (!validation.valid) {
    // Return a fresh BLOCKED state rather than propagating corrupted data.
    return issued({
      currentState: STATES.BLOCKED,
      p0Approved: false,
      p1Approved: false,
      tApproved: false,
      pinnedSystemIdentifier: null,
      history: Object.freeze([])
    });
  }

  const current = safeGet(state, 'currentState');
  const oldHistory = safeGet(state, 'history') || [];
  if (oldHistory.length >= 32) return blocked();
  const history = [...oldHistory, current];
  let nextState = current;
  let p0Approved = safeGet(state, 'p0Approved');
  let p1Approved = safeGet(state, 'p1Approved');
  let tApproved  = safeGet(state, 'tApproved');
  let pinnedSystemIdentifier = safeGet(state, 'pinnedSystemIdentifier');

  // No recovery transition exists. Preserve terminal history and state.
  if (TERMINAL_STATES.has(current)) {
    return state;
  } else {
    switch (action) {
      case 'SUBMIT_FOR_P0_REVIEW':
        if (current === STATES.UNINITIALIZED) {
          nextState = STATES.P0_REVIEW_REQUIRED;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'GRANT_P0_AUTHORIZATION':
        if (current === STATES.P0_REVIEW_REQUIRED) {
          const approved = safeGet(payload, 'ownerApproved');
          const docRef   = safeGet(payload, 'authorizationDocRef');
          if (approved === true && typeof docRef === 'string' && docRef.trim().length > 0) {
            p0Approved = true;
            nextState = STATES.P0_AUTHORIZED;
          } else {
            nextState = STATES.BLOCKED;
          }
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'START_P0_INIT':
        if (current === STATES.P0_AUTHORIZED && p0Approved === true) {
          nextState = STATES.P0_IN_PROGRESS;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'FINISH_P0_INIT':
        if (current === STATES.P0_IN_PROGRESS) {
          const initSuccess = safeGet(payload, 'initSuccess');
          nextState = (initSuccess === true)
            ? STATES.P0_COMPLETED_UNVERIFIED
            : STATES.UNKNOWN_OUTCOME;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'PIN_CLUSTER_IDENTITY': {
        if (current === STATES.P0_COMPLETED_UNVERIFIED) {
          const sid = safeGet(payload, 'systemIdentifier');
          if (policy.validateProtectedClusterExclusion(sid).allowed) {
            pinnedSystemIdentifier = sid;
            nextState = STATES.P0_IDENTITY_PINNED;
          } else {
            nextState = STATES.BLOCKED;
          }
        } else {
          nextState = STATES.BLOCKED;
        }
        break;
      }

      case 'SUBMIT_FOR_P1_REVIEW':
        if (current === STATES.P0_IDENTITY_PINNED && pinnedSystemIdentifier) {
          nextState = STATES.P1_REVIEW_REQUIRED;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'GRANT_P1_AUTHORIZATION':
        if (current === STATES.P1_REVIEW_REQUIRED && pinnedSystemIdentifier) {
          const approved = safeGet(payload, 'ownerApproved');
          const docRef   = safeGet(payload, 'authorizationDocRef');
          if (approved === true && typeof docRef === 'string' && docRef.trim().length > 0) {
            p1Approved = true;
            nextState = STATES.P1_AUTHORIZED;
          } else {
            nextState = STATES.BLOCKED;
          }
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'START_P1_PROVISIONING':
        if (current === STATES.P1_AUTHORIZED && p1Approved === true && pinnedSystemIdentifier) {
          nextState = STATES.P1_IN_PROGRESS;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'FINISH_P1_PROVISIONING':
        if (current === STATES.P1_IN_PROGRESS) {
          const ok = safeGet(payload, 'provisioningSuccess');
          nextState = (ok === true) ? STATES.P1_COMPLETED_UNVERIFIED : STATES.UNKNOWN_OUTCOME;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'VERIFY_P1_DATABASE_AND_ROLES':
        if (current === STATES.P1_COMPLETED_UNVERIFIED) {
          const dbOk    = safeGet(payload, 'dbEmptyVerified');
          const rolesOk = safeGet(payload, 'rolesVerified');
          if (dbOk === true && rolesOk === true) {
            nextState = STATES.P1_VERIFIED;
          } else {
            nextState = STATES.BLOCKED;
          }
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'SUBMIT_FOR_T_REVIEW':
        if (current === STATES.P1_VERIFIED && pinnedSystemIdentifier) {
          nextState = STATES.T_REVIEW_REQUIRED;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'GRANT_T_AUTHORIZATION':
        if (current === STATES.T_REVIEW_REQUIRED && pinnedSystemIdentifier) {
          const approved = safeGet(payload, 'ownerApproved');
          const docRef   = safeGet(payload, 'authorizationDocRef');
          if (approved === true && typeof docRef === 'string' && docRef.trim().length > 0) {
            tApproved = true;
            nextState = STATES.T_AUTHORIZED;
          } else {
            nextState = STATES.BLOCKED;
          }
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'START_T_VERIFICATION':
        if (current === STATES.T_AUTHORIZED && tApproved === true && pinnedSystemIdentifier) {
          nextState = STATES.T_IN_PROGRESS;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'FINISH_T_VERIFICATION':
        if (current === STATES.T_IN_PROGRESS) {
          const ok = safeGet(payload, 'testSuccess');
          nextState = (ok === true) ? STATES.T_COMPLETED : STATES.UNKNOWN_OUTCOME;
        } else {
          nextState = STATES.BLOCKED;
        }
        break;

      case 'TRIGGER_FAULT':
        nextState = STATES.BLOCKED;
        break;

      case 'TRIGGER_UNKNOWN':
        nextState = STATES.UNKNOWN_OUTCOME;
        break;

      default:
        // Unknown action: fail closed.
        nextState = STATES.BLOCKED;
        break;
    }
  }

  return issued({
    currentState: nextState,
    p0Approved,
    p1Approved,
    tApproved,
    pinnedSystemIdentifier,
    history: Object.freeze(history)
  });
}

module.exports = Object.freeze({
  STATES,
  TERMINAL_STATES,
  createInitialState,
  validateStateObject,
  transition
});
