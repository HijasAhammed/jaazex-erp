import { isIP } from 'node:net';
import { RequestHandler } from 'express';
import { ResponseFormatter } from '../utils/api-response';

// Render documents that its Cloudflare edge overwrites CF-Connecting-IP on
// requests to public web services. This trust boundary does NOT apply to
// direct/private ingress or other hosting providers. Never use X-Forwarded-For
// as a fallback (a caller can prepopulate that header).
export const renderClientIp: RequestHandler = (req, res, next) => {
  if (process.env.RENDER !== 'true') {
    next();
    return;
  }

  const forwardedIp = req.headers['cf-connecting-ip'];
  if (typeof forwardedIp === 'string' && isIP(forwardedIp) !== 0) {
    // Express req.ip is normally a getter. Override for this request so
    // auditing, activation throttling and express-rate-limit agree.
    Object.defineProperty(req, 'ip', {
      configurable: true,
      value: forwardedIp,
    });
    next();
    return;
  }

  // Never allow authentication or activation-code endpoints to silently
  // revert to Render's shared loopback IP when edge metadata is unavailable.
  if (req.path.startsWith('/api/v1/auth/')) {
    ResponseFormatter.error(
      res,
      'Authentication temporarily unavailable.',
      503,
      'CLIENT_IP_UNAVAILABLE'
    );
    return;
  }

  // Health checks and other diagnostics can still work without the header;
  // Express will use the socket IP and we do not trust caller-supplied XFF.
  next();
};
