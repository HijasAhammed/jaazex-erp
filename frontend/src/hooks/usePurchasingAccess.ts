import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {apiClient} from '../services/api';
export function usePurchasingAccess(){
 const {company,user,isAuthenticated}=useAuth();const scope=JSON.stringify([company?.id,user?.id,user?.permissions]);
 const [state,setState]=useState({scope:'',loading:true,enabled:false,error:false});
 useEffect(()=>{const controller=new AbortController();setState({scope,loading:true,enabled:false,error:false});
 if(!isAuthenticated||!company||!user){setState({scope,loading:false,enabled:false,error:false});return()=>controller.abort();}
 void apiClient.get('/tenant/purchasing-access',{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setState({scope,loading:false,enabled:r.data.success===true&&r.data.data?.companyId===company.id&&r.data.data?.enabled===true,error:false});}).catch(()=>{if(!controller.signal.aborted)setState({scope,loading:false,enabled:false,error:true});});return()=>controller.abort();
 },[scope,isAuthenticated]);
 return state.scope===scope?state:{scope,loading:true,enabled:false,error:false};
}
