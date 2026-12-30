import hashlib, hmac, json, os, subprocess, tempfile, time, urllib.request, urllib.error, urllib.parse, uuid

SUPABASE_URL=os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
CALLBACK_SECRET=os.environ["IDENTITY_SCAN_CALLBACK_SECRET"].encode()
CALLBACK_URL=os.environ["IDENTITY_SCAN_CALLBACK_URL"]
WORKER_ID=os.getenv("SCANNER_WORKER_ID", "gaia-clamav-"+str(uuid.uuid4())[:8])
MAX_BYTES=10*1024*1024

def request(url, method="GET", body=None, headers=None):
    data=None if body is None else json.dumps(body,separators=(",",":")).encode()
    h={"apikey":SERVICE_KEY,"Authorization":"Bearer "+SERVICE_KEY,"Content-Type":"application/json"}
    if headers: h.update(headers)
    req=urllib.request.Request(url,data=data,headers=h,method=method)
    with urllib.request.urlopen(req,timeout=60) as res: return res.read()

def rpc(name,payload):
    return request(SUPABASE_URL+"/rest/v1/rpc/"+name,"POST",payload)

def claim():
    raw=rpc("identity_document_scan_claim",{"p_worker_id":WORKER_ID})
    value=json.loads(raw or b"null")
    return value

def validate_download(data, job):
    if job["bucket"]!="identity-onboarding-documents": raise ValueError("UNEXPECTED_BUCKET")
    path=job["path"]
    if not path or ".." in path.split("/") or path.startswith("/"): raise ValueError("INVALID_STORAGE_PATH")
    if len(data)>MAX_BYTES or len(data)!=int(job["byte_size"]): raise ValueError("FILE_SIZE_MISMATCH")
    digest=hashlib.sha256(data).hexdigest()
    if not hmac.compare_digest(digest,job["sha256"]): raise ValueError("SHA256_MISMATCH")
    return digest

def classify_clamav_result(returncode):
    if returncode==0: return "clean"
    if returncode==1: return "infected"
    return "error"

def callback_signature(body):
    raw=json.dumps(body,separators=(",",":"))
    return raw,hmac.new(CALLBACK_SECRET,raw.encode(),hashlib.sha256).hexdigest()

def download(job, target):
    if job["bucket"]!="identity-onboarding-documents": raise ValueError("UNEXPECTED_BUCKET")
    path=job["path"]
    if not path or ".." in path.split("/") or path.startswith("/"): raise ValueError("INVALID_STORAGE_PATH")
    url=SUPABASE_URL+"/storage/v1/object/"+job["bucket"]+"/"+urllib.parse.quote(path,safe="/")
    data=request(url)
    validate_download(data,job)
    with open(target,"wb") as f: f.write(data)

def versions():
    try:
        eng=subprocess.check_output(["clamdscan","--version"],text=True,timeout=10).strip()[:120]
    except Exception: eng="ClamAV"
    sig="db-mtime-"+str(int(max((os.path.getmtime("/var/lib/clamav/"+n) for n in os.listdir("/var/lib/clamav") if n.endswith((".cvd",".cld"))),default=0)))
    return eng,sig

def callback(job,outcome,engine,signature,error=None):
    body={"document_id":job["document_id"],"outcome":outcome,"engine":engine,"signature_version":signature,"error_code":error}
    raw,digest=callback_signature(body)
    request(CALLBACK_URL,"POST",body,{"x-gaia-scan-signature":digest})

def scan(job):
    engine,signature=versions()
    try:
        with tempfile.NamedTemporaryFile(prefix="gaia-id-",delete=True) as f:
            download(job,f.name)
            result=subprocess.run(["clamdscan","--fdpass","--no-summary",f.name],capture_output=True,text=True,timeout=90)
            outcome=classify_clamav_result(result.returncode)
            if outcome=="clean": callback(job,outcome,engine,signature); return
            if outcome=="infected": callback(job,outcome,engine,signature,"MALWARE_DETECTED"); return
            callback(job,outcome,engine,signature,"CLAMAV_SCAN_ERROR")
    except subprocess.TimeoutExpired:
        callback(job,"timeout",engine,signature,"SCAN_TIMEOUT")
    except Exception as exc:
        code=str(exc).split(":")[0][:64] or "SCANNER_ERROR"
        callback(job,"error",engine,signature,code)

def main():
    while True:
        try:
            job=claim()
            if job: scan(job)
            else: time.sleep(3)
        except urllib.error.HTTPError as e:
            print("scanner_http_error",e.code,flush=True); time.sleep(10)
        except Exception as e:
            print("scanner_worker_error",type(e).__name__,flush=True); time.sleep(10)

if __name__=="__main__": main()
