// Export or inspect only; credentials and key are provided by an approved private environment.
import { writeEvidence,readEvidence,recoveryReport } from './archive-file.mjs';
import { ID } from './queue.mjs';
const [project,mode,path,batchId]=process.argv.slice(2);
const key=process.env.TEAM_RELAY_ARCHIVE_KEY??'';
if(!ID.test(project??'')||!['snapshot','archiveget','inspect'].includes(mode)||!path||
    !/^[a-f0-9]{64}$/.test(key)||(mode==='archiveget'?!ID.test(batchId??''):batchId!==undefined))
  throw new Error('Provide project, snapshot|archiveget|inspect, private filename and TEAM_RELAY_ARCHIVE_KEY (archiveget also needs batch ID)');
if(mode==='inspect') {
  const record=await readEvidence(path,project,key);
  console.log(JSON.stringify(recoveryReport(record,project),null,2));
} else {
  const url=new URL(process.env.TEAM_RELAY_URL??''),token=process.env.TEAM_RELAY_TOKEN??'';
  if(!/^[a-f0-9]{64}$/.test(token)||url.username||url.password||url.search||url.hash||url.pathname!=='/'||
    !(url.protocol==='https:'||(url.protocol==='http:'&&url.hostname==='127.0.0.1'))) throw new Error('Provide private relay URL and owner token');
  const response=await fetch(new URL('/v1/projects/'+project+'/'+mode,url),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    body:JSON.stringify(mode==='archiveget'?{batchId}:{})
  });
  if(!response.ok) throw new Error('Archive request rejected: HTTP '+response.status);
  // Bound the response independently; never spill a plaintext export to disk or stdout.
  const reader=response.body.getReader(),chunks=[];let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;
    length+=value.length;if(length>3_000_000){await reader.cancel();throw new Error('Evidence response too large');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(body.ok!==true) throw new Error('Archive request rejected');
  await writeEvidence(path,body.result,project,key);
  console.log('Encrypted evidence saved (private file); no live import performed.');
}
