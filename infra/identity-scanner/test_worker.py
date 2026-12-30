import hashlib
import hmac
import json
import os
import unittest
from unittest.mock import patch

os.environ.setdefault("SUPABASE_URL","https://example.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY","test-service-key")
os.environ.setdefault("IDENTITY_SCAN_CALLBACK_URL","https://example.supabase.co/functions/v1/identity-scan-callback")
os.environ.setdefault("IDENTITY_SCAN_CALLBACK_SECRET","test-callback-secret")
from worker import MAX_BYTES, callback_signature, classify_clamav_result, validate_download

class ScannerWorkerTests(unittest.TestCase):
    def job(self,data):
        return {"bucket":"identity-onboarding-documents","path":"user/case/evidence.jpg",
                "byte_size":len(data),"sha256":hashlib.sha256(data).hexdigest()}

    def test_clean_infected_and_error_exit_codes(self):
        self.assertEqual(classify_clamav_result(0),"clean")
        self.assertEqual(classify_clamav_result(1),"infected")
        self.assertEqual(classify_clamav_result(2),"error")
        self.assertEqual(classify_clamav_result(124),"error")

    def test_download_integrity_and_scope(self):
        data=b"non-sensitive-test-fixture"
        self.assertEqual(validate_download(data,self.job(data)),hashlib.sha256(data).hexdigest())
        wrong=self.job(data); wrong["sha256"]="0"*64
        with self.assertRaisesRegex(ValueError,"SHA256_MISMATCH"): validate_download(data,wrong)
        wrong=self.job(data); wrong["bucket"]="public"
        with self.assertRaisesRegex(ValueError,"UNEXPECTED_BUCKET"): validate_download(data,wrong)
        wrong=self.job(data); wrong["path"]="../escape"
        with self.assertRaisesRegex(ValueError,"INVALID_STORAGE_PATH"): validate_download(data,wrong)

    def test_size_limit_and_exact_size(self):
        data=b"abc"; wrong=self.job(data); wrong["byte_size"]=2
        with self.assertRaisesRegex(ValueError,"FILE_SIZE_MISMATCH"): validate_download(data,wrong)
        wrong=self.job(data); wrong["byte_size"]=MAX_BYTES+1
        with self.assertRaisesRegex(ValueError,"FILE_SIZE_MISMATCH"): validate_download(b"x"*(MAX_BYTES+1),wrong)

    def test_callback_signature_is_hmac_sha256_over_exact_json(self):
        body={"document_id":"d","outcome":"clean","engine":"ClamAV","signature_version":"db-1","error_code":None}
        raw,digest=callback_signature(body)
        expected=hmac.new(b"test-callback-secret",raw.encode(),hashlib.sha256).hexdigest()
        self.assertEqual(digest,expected)
        self.assertEqual(json.loads(raw),body)

if __name__=="__main__": unittest.main()
