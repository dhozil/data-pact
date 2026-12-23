import {createClient,isSuccessful} from '../app/node_modules/genlayer-js/dist/index.js';
import {studionet} from '../app/node_modules/genlayer-js/dist/chains/index.js';
import {spawn} from 'node:child_process';
import {writeFileSync,readFileSync,existsSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const address=process.env.DATAPACT_ADDRESS||'0x29d9A24c64cc7054e9e926CcbB41B2Fe048A41ff';
const owner='0x3958A649b41cd7C8561F4233cC0F5b0469Bc98E0';
const client=createClient({chain:studionet});
const file=new URL('../artifacts/onchain-results.json',import.meta.url);
mkdirSync(new URL('../artifacts/',import.meta.url),{recursive:true});
const results=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{address,transactions:[],checks:[]};
delete results.error;
const save=()=>writeFileSync(file,JSON.stringify(results,null,2));
const serial=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v instanceof Map?Object.fromEntries(v):v));
const read=async(method,args=[])=>serial(await client.readContract({address,functionName:method,args}));
const check=(label,condition)=>{assert.ok(condition,label);if(!results.checks.includes(label))results.checks.push(label);save();console.log('PASS',label)};
async function verifyExistingScenario(){
 const datasets=await read('get_datasets');
 const dataset=Object.values(datasets).find(x=>x.intent_id==='dp-e2e-20261222-dataset-v3');
 if(!dataset)return false;
 const requests=await read('get_requests');
 const r1=requests['1'];const r2=requests['2'];const r3=requests['3'];const r4=requests['4'];
 if(!r1||!r2||!r3||!r4)return false;
 check('existing deployment state is reused',true);
 check('readback dataset matches committed E2E record',dataset.title==='DataPact Community Health'&&dataset.license_version==='v1.0');
 check('readback granted request',r1.status==='granted'&&Number(r1.revision)===1);
 check('readback cancelled request',r2.status==='cancelled');
 check('readback rejected request',r3.status==='rejected');
 check('readback revised awaiting-owner request',r4.status==='awaiting_owner'&&Number(r4.revision)===2&&JSON.parse(r4.assessment_json).result==='compatible');
 const history=await read('get_assessment_history',[4]);
 check('readback preserves assessment history',Object.values(history).length===2);
 const grant=await read('get_grant',[1]);
 check('readback grant snapshot',grant.purpose===r1.purpose&&Number(grant.assessment_id)===Number(r1.assessment_id));
 check('readback exact dataset intent',Number(await read('get_intent_record',['dataset',owner,'dp-e2e-20261222-dataset-v3']))===1);
 check('readback exact request intent',Number(await read('get_intent_record',['request',owner,'dp-e2e-20261222-request-v3']))===1);
 return true;
}
const cli=(args)=>new Promise((resolve,reject)=>{
 const p=spawn(process.execPath,['C:/Users/dhozi/AppData/Roaming/npm/node_modules/genlayer/dist/index.js',...args],{windowsHide:true});
 let out='';p.stdout.on('data',c=>out+=c);p.stderr.on('data',c=>out+=c);p.on('error',reject);
 p.on('close',code=>resolve({code,out}));
});
async function receipt(label,hash,expected=true){
 const r=await client.waitForTransactionReceipt({hash,waitUntil:'finalized',fullTransaction:true,interval:5000,retries:100});
 const ok=isSuccessful(r);
 results.transactions.push({label,hash,success:ok,status:r.statusName,lifecycle:r.lifecycle,execution:r.txExecutionResultName});
 save();assert.equal(ok,expected,label+' execution');console.log('FINAL',label,hash,ok);return r;
}
async function write(label,method,args,expected=true){
 const prior=results.transactions.find(t=>t.label===label);
 if(prior){assert.equal(prior.success,expected,label);return}
 const r=await cli(['write',address,method,'--args',...args.map(x=>typeof x==='string'?x:JSON.stringify(x))]);
 const hash=r.out.match(/Write Transaction Hash:\s*(0x[a-fA-F0-9]{64})/)?.[1];
 if(!hash){
  if(!expected&&r.out.includes('execution failed')){
   results.transactions.push({label,hash:null,success:false,status:'simulation-rejected',execution:'not-submitted'});save();console.log('REJECTED BEFORE SUBMISSION',label);return
  }
  writeFileSync(new URL('../artifacts/onchain-last-error.log',import.meta.url),r.out);throw new Error(label+': no transaction hash; see artifacts/onchain-last-error.log')
 }
 console.log('SUBMITTED',label,hash);
 await receipt(label,hash,expected);
}
try{
 assert.equal(address.toLowerCase(),'0x29d9a24c64cc7054e9e926ccbb41b2fe048a41ff','Use the fresh DataPact deployment');
 check('deployed code is readable',typeof await read('get_datasets')==='object');
 check('collection views expose current deployment state',Object.keys(await read('get_datasets')).length>=1&&Object.keys(await read('get_requests')).length>=1);
 if(await verifyExistingScenario()){
  console.log('READONLY EXISTING SCENARIO VERIFIED',results.checks.length,'checks; no duplicate writes submitted');
  save();
  process.exit(0);
 }
 await write('publish','publish_dataset',['DataPact Community Health','Synthetic community health survey for non-identifying academic research.','v1.0',[{id:'research',text:'Academic and public-interest research only.'},{id:'privacy',text:'No re-identification or attempts to identify individuals.'}],'dp-e2e-20261222-dataset-v3']);
 const datasetId=Number(await read('get_intent_record',['dataset',owner,'dp-e2e-20261222-dataset-v3']));
 assert.equal(datasetId,1);
 await write('request-1','request_access',[datasetId,'Academic research into aggregate community health trends only. I will not identify individuals or attempt re-identification.','dp-e2e-20261222-request-v3']);
 const requestId=Number(await read('get_intent_record',['request',owner,'dp-e2e-20261222-request-v3']));
 assert.equal(requestId,1);
 const d=await read('get_dataset',[datasetId]);
 check('published license and owner',d.license_version==='v1.0'&&String(d.owner).toLowerCase()===owner.toLowerCase());
 check('exact publish intent',Number(await read('get_intent_record',['dataset',owner,'dp-e2e-20261222-dataset-v3']))===datasetId);
 check('exact request intent',Number(await read('get_intent_record',['request',owner,'dp-e2e-20261222-request-v3']))===requestId);
 await write('assess-1','assess_request',[requestId,1,'dp-e2e-assess-v3']);
 const q=await read('get_request',[requestId]);const a=await read('get_assessment',[Number(q.assessment_id)]);
 check('assessment binds exact request and purpose',Number(a.request_id)===1&&a.purpose===q.purpose&&a.terms_json===d.terms_json);
 const outcome=JSON.parse(q.assessment_json);check('compatible per-clause result',outcome.result==='compatible'&&outcome.clauses.length===2&&outcome.clauses.every(c=>c.status==='satisfied'));
 await write('stale-grant','grant_access',[requestId,99999],false);
 check('stale grant leaves awaiting owner',(await read('get_request',[requestId])).status==='awaiting_owner');
 await write('grant-1','grant_access',[requestId,Number(q.assessment_id)]);
 const grant=await read('get_grant',[requestId]);check('grant snapshots purpose and license',grant.purpose===q.purpose&&grant.terms_json===d.terms_json&&Number(grant.assessment_id)===Number(q.assessment_id));
 await write('duplicate-grant','grant_access',[requestId,Number(q.assessment_id)],false);
 await write('cancel-granted','cancel_request',[requestId,1],false);
 check('terminal grant preserved',(await read('get_request',[requestId])).status==='granted');
 await write('request-cancel','request_access',[datasetId,'Academic research. No identifying individuals.','dp-e2e-cancel-v3']);
 const cancelId=Number(await read('get_intent_record',['request',owner,'dp-e2e-cancel-v3']));
 await write('stale-cancel','cancel_request',[cancelId,999],false);
 await write('cancel','cancel_request',[cancelId,1]);
 check('cancel state',(await read('get_request',[cancelId])).status==='cancelled');
 await write('request-reject','request_access',[datasetId,'Academic research. No identifying individuals.','dp-e2e-reject-v3']);
 const rejectId=Number(await read('get_intent_record',['request',owner,'dp-e2e-reject-v3']));
 await write('reject','reject_access',[rejectId,1]);
 check('reject state',(await read('get_request',[rejectId])).status==='rejected');
 await write('replay-request-intent','request_access',[datasetId,'Different purpose','dp-e2e-reject-v3'],false);
 await write('request-unclear','request_access',[datasetId,'I may use this dataset. The intended activity and privacy practices are not decided yet.','dp-e2e-unclear-v3']);
 const unclearId=Number(await read('get_intent_record',['request',owner,'dp-e2e-unclear-v3']));
 await write('assess-unclear','assess_request',[unclearId,1,'dp-e2e-unclear-assess-v3']);
 check('unclear result',(await read('get_request',[unclearId])).status==='assessment_unclear');
 const purpose='Academic research into community health trends only. I will not attempt to identify individuals.';
 await write('clarify','clarify_request',[unclearId,1,purpose]);
 await write('stale-assessment','assess_request',[unclearId,1,'dp-e2e-stale-v3'],false);
 await write('reassess','assess_request',[unclearId,2,'dp-e2e-reassess-v3']);
 const history=await read('get_assessment_history',[unclearId]);check('history preserves both revisions',Object.values(history).length===2&&Object.values(history).some(x=>Number(x.revision)===1)&&Object.values(history).some(x=>Number(x.revision)===2));
 check('revised compatible',JSON.parse((await read('get_request',[unclearId])).assessment_json).result==='compatible');
 check('list datasets view',Object.keys(await read('get_datasets')).length>=1);
 check('list requests view',Object.keys(await read('get_requests')).length>=4);
 console.log('COMPLETE',results.checks.length,'checks',results.transactions.filter(t=>t.status==='FINALIZED').length,'finalized transactions',results.transactions.filter(t=>t.status==='simulation-rejected').length,'simulation rejections');
}catch(e){results.error=String(e);save();console.error('STOP',String(e));process.exitCode=1}

