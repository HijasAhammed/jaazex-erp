import React,{useEffect,useRef,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {usePurchasingAccess} from '../hooks/usePurchasingAccess';
import {formatFinancialCurrency} from '../utils/financial-format';
export const financeInput='w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50';
export const financeButton='rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50';
export const FinanceCard:React.FC<React.PropsWithChildren>=({children})=><section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-6 space-y-4">{children}</section>;
export const financeError=(e:unknown)=>{const x=e as {response?:{status?:number;data?:{error?:{message?:string}}}};return x.response?.status===403?'Access denied by permissions or Purchasing subscription.':x.response?.data?.error?.message||'Request could not be completed. Please retry.';};
export const money=(s:string,c:string)=>{try{return formatFinancialCurrency(s,c);}catch{return 'Unavailable';}};
export const day=(s?:string|null)=>s&&/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):'Unavailable';
export function decimalUnits(s:string,scale=2):bigint {if(!new RegExp('^\\d+(\\.\\d{1,'+scale+'})?$').test(s))throw Error('Invalid decimal input');const [a,b='']=s.split('.');return BigInt(a+b.padEnd(scale,'0'));}
export const roundedCost=(s:string)=>{const cents=(decimalUnits(s,4)+50n)/100n;return (cents/100n).toString()+'.'+(cents%100n).toString().padStart(2,'0');};
export const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!s.startsWith('0000')&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function useAlive(){const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);return alive;}
export function useFinanceResource<T>(key:string,load:(signal:AbortSignal)=>Promise<T>){const [attempt,setAttempt]=useState(0);const [state,setState]=useState<{key:string;data?:T;error?:string;busy:boolean}>({key:'',busy:true});
 useEffect(()=>{const controller=new AbortController();setState({key,busy:true});void load(controller.signal).then(data=>{if(!controller.signal.aborted)setState({key,data,busy:false});}).catch(e=>{if(!controller.signal.aborted)setState({key,error:financeError(e),busy:false});});return()=>controller.abort();},[key,attempt]);
 useEffect(()=>{if(typeof window==='undefined')return;const refresh=()=>setAttempt(n=>n+1);window.addEventListener('jaazex:supplier-finance-changed',refresh);return()=>window.removeEventListener('jaazex:supplier-finance-changed',refresh);},[]);
 return {...(state.key===key?state:{key,busy:true}),refresh:()=>setAttempt(n=>n+1)};
}
export function SupplierFinanceGate({permission,children,additionalPermissions=[]}:{permission:string;children:React.ReactNode;additionalPermissions?:string[]}){const {company,user,isLoading,isAuthenticated}=useAuth();const access=usePurchasingAccess();
 if(isLoading||access.loading)return <p role="status">Loading purchasing access...</p>;
 if(!isAuthenticated||!user||!company||(user.companyId!==undefined&&user.companyId!==company.id)||!access.enabled||(![permission,...additionalPermissions].every(p=>user.permissions.includes(p))&&user.role!=='SUPER_ADMIN'))return <p role="alert">{access.error?'Purchasing access could not be verified. Refresh the page to retry.':'Access denied by permissions or Purchasing subscription.'}</p>;
 return <React.Fragment key={JSON.stringify([company.id,company.currency,company.country,user.id,[...user.permissions].sort()])}>{children}</React.Fragment>;
}
export function FinanceTable({headers,children}:{headers:string[];children:React.ReactNode}){return <div className="overflow-x-auto"><table className="w-full text-left text-sm whitespace-nowrap"><thead className="border-b border-slate-700 text-slate-400"><tr>{headers.map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{children}</tbody></table></div>;}
export function FinanceState({busy,error,retry}:{busy:boolean;error?:string;retry:()=>void}){return <>{busy&&<div role="status" className="animate-pulse rounded-lg bg-slate-800 p-6">Loading financial records...</div>}{error&&<div role="alert"><p>{error}</p><button className={financeButton} onClick={retry}>Retry</button></div>}</>;}

export const announceSupplierFinanceChange=()=>{if(typeof window!=='undefined')window.dispatchEvent(new Event('jaazex:supplier-finance-changed'));};

export function FinanceDialog({titleId,onClose,busy,children}:{titleId:string;onClose:()=>void;busy:boolean;children:React.ReactNode}){
 const panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(typeof document==='undefined')return;const previous=document.activeElement;panel.current?.querySelector<HTMLElement>('button')?.focus();return()=>{if(typeof HTMLElement!=='undefined'&&previous instanceof HTMLElement)previous.focus();};},[]);
 return <div role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panel} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.preventDefault();onClose();}if(e.key==='Tab'){const nodes=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')||[]);if(!nodes.length){e.preventDefault();return;}const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}} className="fixed inset-0 z-50 bg-slate-950/90 p-4 flex items-center justify-center"><div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">{children}</div></div>;
}
