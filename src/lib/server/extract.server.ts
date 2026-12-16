import { currentUser } from './session.server';
import { sameOrigin, apiError } from './http.server';
import { fileValidation, MAX_FILE_BYTES, MAX_CONTENT_CHARS } from '../analysis';
export async function extractRequest(request:Request){
 if(!sameOrigin(request))return apiError(403,'Forbidden');
 if(!await currentUser())return apiError(401,'Please sign in again.');
 if(Number(request.headers.get('content-length')??'0')>MAX_FILE_BYTES+10000)return apiError(413,'File is larger than 5 MB.');
 const form=await request.formData().catch(()=>null),file=form?.get('file');
 if(!(file instanceof File))return apiError(400,'No file uploaded.');
 const invalid=fileValidation(file.name,file.size);if(invalid)return apiError(415,invalid);
 let text:string;
 try{
  if(file.name.toLowerCase().endsWith('.pdf')){
   const bytes=new Uint8Array(await file.arrayBuffer());if(String.fromCharCode(...bytes.slice(0,4))!=='%PDF')return apiError(415,'That file is not a valid PDF.');
   const {extractText,getDocumentProxy}=await import('unpdf');
   const pdf=await getDocumentProxy(bytes);try{const result=await extractText(pdf,{mergePages:true});text=result.text;}finally{await pdf.loadingTask.destroy();}
  }else{text=await file.text();if(text.includes('\u0000'))return apiError(415,'That file looks binary, not text.');}
 }catch{return apiError(422,'Could not read that file. It may be damaged, encrypted or unsupported.');}
 text=text.trim();if(!text)return apiError(422,'No readable text found. Scanned PDFs need OCR before upload.');
 return Response.json({name:file.name.slice(0,200),text:text.slice(0,MAX_CONTENT_CHARS),truncated:text.length>MAX_CONTENT_CHARS},{headers:{'cache-control':'no-store'}});
}
