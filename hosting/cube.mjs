// CUBE's website sometimes omits its public GoGetSSL intermediate.
// Use only the issuer indicated in its TLS certificate, pinned by digest
// and verified against Node's trusted roots. Never install it system-wide.
import {X509Certificate,createHash} from 'node:crypto'
import {rootCertificates} from 'node:tls'
import {get} from 'node:https'

export async function cubeReader(){
  const url='http://crt.usertrust.com/GoGetSSLRSADVCA.crt'
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)})
  if(!response.ok)throw Error('Issuer unavailable')
  const bytes=Buffer.from(await response.arrayBuffer())
  if(createHash('sha256').update(bytes).digest('hex')!=='43cac31ef8e8ba1b4b16b8206e4c0a26c5badb2fc3aa09e90170e41b66c2fd64')throw Error('Unexpected issuer')
  const issuer=new X509Certificate(bytes)
  const trusted=rootCertificates.some(pem=>{
    const root=new X509Certificate(pem)
    return issuer.checkIssued(root)&&issuer.verify(root.publicKey)
  })
  if(!trusted||!issuer.ca||Date.now()<Date.parse(issuer.validFrom)||Date.now()>Date.parse(issuer.validTo))throw Error('Invalid issuer')
  return function readCube(url,options){
    if(new URL(url).origin!=='https://www.cubeent.co.kr')throw Error('Invalid origin')
    return new Promise((resolve,reject)=>{
      get(url,{headers:options.headers,signal:options.signal,ca:[...rootCertificates,issuer.toString()],rejectUnauthorized:true,agent:false},res=>{
        const parts=[]
        res.on('data',part=>parts.push(part))
        res.on('error',reject)
        res.on('end',()=>resolve(new Response(Buffer.concat(parts),{status:res.statusCode,headers:res.headers})))
      }).on('error',reject)
    })
  }
}
