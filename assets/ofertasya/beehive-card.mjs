let sdkPromise;const reported=new Set();
function reportStage(error){if(!/^card_(config|disabled|sdk|fingerprint)$/.test(error.code||'')||reported.has(error.code))return;reported.add(error.code);fetch('/api/card/client-error',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stage:error.code}),keepalive:true}).catch(()=>{});}

const SDK_URL='https://api.conta.paybeehive.com.br/v1/js';
const fail=(stage='sdk')=>Object.assign(new Error(stage==='config'?'A configuração do cartão não respondeu. Atualize a página e tente novamente.':stage==='disabled'?'O cartão está temporariamente indisponível nesta loja.':stage==='fingerprint'?'O serviço de segurança do cartão não carregou. No Opera, confira se os scripts de pagamento deste site estão permitidos ou tente em outro navegador.':'O navegador não permitiu carregar o serviço do cartão ou a conexão falhou. No Opera, confira as permissões de scripts deste site ou tente em outro navegador.'),{code:'card_'+stage});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function currentSDK(){const name=window.HopyPayHelper?.getJsVariableName?.();return window.BeehivePay||window.HopyPay||(name&&window[name]);}
function loadScript(){return new Promise((resolve,reject)=>{const script=document.createElement('script');let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove?.();reject(error)}else resolve()};const timer=setTimeout(()=>finish(fail()),25000);script.src=SDK_URL;script.async=true;script.onload=()=>finish();script.onerror=()=>finish(fail());document.head.append(script)})}
export async function prepareBeehiveCard(){
 if(!sdkPromise)sdkPromise=(async()=>{
  let config;for(let attempt=0;attempt<2;attempt++){try{const r=await fetch('/api/payment-config',{signal:AbortSignal.timeout(15000),cache:'no-store'});config=await r.json();if(!r.ok)throw fail();break}catch(error){if(attempt)throw fail('config');await pause(300)}}
  if(!config?.card_enabled||!config.public_key)throw fail('disabled');
  if(!currentSDK()){for(let attempt=0;attempt<2;attempt++){try{await loadScript();break}catch(error){if(attempt)throw error;await pause(300)}}}
  const sdk=currentSDK();if(!sdk?.encrypt||!sdk?.is3DSAvailable||!sdk?.authenticate3DS||!sdk?.setPublicKey)throw fail();
  await sdk.setPublicKey(config.public_key);sdk.setTestMode?.(false);
  const deadline=Date.now()+30000;while(!window.HopyFingerprint&&Date.now()<deadline)await pause(100);if(!window.HopyFingerprint)throw fail('fingerprint');return sdk;
 })().catch(error=>{sdkPromise=null;reportStage(error);throw error});return sdkPromise;
}
export function validCard(card){
 const number=String(card.number||'').replace(/\D/g,'');if(!/^\d{13,19}$/.test(number)||/^(\d)\1+$/.test(number)||!/^\d{3,4}$/.test(card.cvv||'')||!String(card.holderName||'').trim().includes(' '))return false;
 let sum=0,double=false;for(let i=number.length-1;i>=0;i--){let n=Number(number[i]);if(double){n*=2;if(n>9)n-=9}sum+=n;double=!double}const month=Number(card.expMonth),year=Number(card.expYear),now=new Date();return sum%10===0&&month>=1&&month<=12&&year<=now.getFullYear()+25&&new Date(year,month,1)>now;
}
export async function tokenizeBeehiveCard(card,{amount,installments,onAuthenticating=()=>{}}){
 if(!validCard(card))throw new Error('Confira o número, nome, validade e código de segurança do cartão.');
 const sdk=await prepareBeehiveCard();try{
  if(await sdk.is3DSAvailable()){onAuthenticating();await sdk.authenticate3DS({amount,currency:'brl',installments,card})}
  const result=await sdk.encrypt(card);const token=typeof result==='string'?result:result?.hash||result?.token||result?.id;
  if(typeof token!=='string'||!/^[A-Za-z0-9._-]{8,512}$/.test(token))throw fail();return token;
 }catch{throw new Error('Não foi possível validar o cartão. Confira os dados, conclua a autenticação solicitada ou escolha PIX.')}
}
