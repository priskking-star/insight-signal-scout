import { beforeEach, describe, expect, it, vi } from 'vitest';
import { File as NodeFile } from 'node:buffer';
const mocks=vi.hoisted(()=>({currentUser:vi.fn(),logError:vi.fn(),streamResponse:vi.fn(),from:vi.fn(),rpc:vi.fn(),extractText:vi.fn(),destroy:vi.fn(),getDocumentProxy:vi.fn()}));
vi.mock('@/lib/server/session.server',()=>({currentUser:mocks.currentUser,logError:mocks.logError}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{from:mocks.from,rpc:mocks.rpc}}));
vi.mock('@lovable.dev/ai-gateway',()=>({streamResponse:mocks.streamResponse,GatewayError:class extends Error {}}));
vi.mock('unpdf',()=>({extractText:mocks.extractText,getDocumentProxy:mocks.getDocumentProxy}));
import {analyzeRequest} from '@/lib/server/analyze.server';
import {extractRequest} from '@/lib/server/extract.server';
const userId='10000000-0000-4000-8000-000000000001';
const convId='10000000-0000-4000-8000-000000000002';
const writes:{table:string;value:unknown}[]=[];
function query(table:string){
 const result={data:{id:convId},error:null};
 const q={select:vi.fn(()=>q),single:vi.fn(async()=>result),insert:vi.fn((value:unknown)=>{writes.push({table,value});return q;}),update:vi.fn((value:unknown)=>{writes.push({table,value});return q;}),eq:vi.fn(()=>q),then:(resolve:(r:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
 return q;
}
function request(){return new Request('http://localhost:8080/api/analyze',{method:'POST',headers:{origin:'http://localhost:8080','content-type':'application/json'},body:JSON.stringify({conversationId:null,content:'Revenue was 12.',question:'What was revenue?',fileName:null})});}
function upload(){
 const boundary='veritas-test';
 return new Request('http://localhost:8080/api/extract',{method:'POST',headers:{origin:'http://localhost:8080','content-type':`multipart/form-data; boundary=${boundary}`},body:`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="report.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nfixture\r\n--${boundary}--\r\n`});
}
beforeEach(()=>{
 vi.clearAllMocks();writes.length=0;
 mocks.currentUser.mockResolvedValue({id:userId,daily_limit:50});mocks.from.mockImplementation(query);mocks.rpc.mockResolvedValue({data:'usage-1',error:null});mocks.logError.mockResolvedValue(undefined);
 mocks.destroy.mockResolvedValue(undefined);mocks.getDocumentProxy.mockResolvedValue({loadingTask:{destroy:mocks.destroy}});mocks.extractText.mockResolvedValue({text:'PDF revenue was 12.'});
 vi.stubGlobal('File',NodeFile);
});
describe('Responses stream contract',()=>{
 it('streams and persists a completed answer without a forbidden store field',async()=>{
  mocks.streamResponse.mockResolvedValue((async function*(){yield{type:'response.output_text.delta',delta:'Revenue was 12.'};yield{type:'response.completed',response:{usage:{input_tokens:8,output_tokens:5}}};})());
  const response=await analyzeRequest(request());const text=await response.text();
  expect(response.status).toBe(200);expect(text).toContain('"type":"done"');expect(text).toContain('Revenue was 12.');
  expect(mocks.streamResponse.mock.calls[0]?.[0]).not.toHaveProperty('store');
  expect(writes).toContainEqual({table:'messages',value:expect.objectContaining({role:'assistant',content:'Revenue was 12.'})});
  expect(writes).toContainEqual({table:'ai_usage',value:{input_tokens:8,output_tokens:5}});
 });
 it('catches errors thrown by SDK iteration and preserves partial answers',async()=>{
  mocks.streamResponse.mockResolvedValue((async function*(){yield{type:'response.output_text.delta',delta:'Partial'};throw new Error('Provider failure');})());
  const text=await(await analyzeRequest(request())).text();
  expect(text).toContain('"type":"error"');expect(text).not.toContain('"type":"done"');expect(mocks.logError).toHaveBeenCalled();
  expect(writes).toContainEqual({table:'messages',value:expect.objectContaining({role:'assistant',content:expect.stringContaining('Partial\n\n[Analysis interrupted.')})});
 });
 it('does not report an incomplete response as completed',async()=>{
  mocks.streamResponse.mockResolvedValue((async function*(){yield{type:'response.incomplete'};})());
  const text=await(await analyzeRequest(request())).text();expect(text).toContain('"type":"error"');expect(text).not.toContain('"type":"done"');
 });
});
describe('PDF resource disposal',()=>{
 it('returns extracted text and disposes the loading task',async()=>{
  const response=await extractRequest(upload());expect(response.status).toBe(200);expect(await response.json()).toMatchObject({text:'PDF revenue was 12.'});expect(mocks.destroy).toHaveBeenCalledOnce();
 });
 it('still disposes the loading task when extraction fails',async()=>{
  mocks.extractText.mockRejectedValue(new Error('Corrupt PDF'));const response=await extractRequest(upload());expect(response.status).toBe(422);expect(mocks.destroy).toHaveBeenCalledOnce();
 });
});
