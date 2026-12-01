# Verify-page regression on a fork: real link passes, edited budget is refused by the grader spec, junk ids show an error, no-grader links say "unverified". usage: python3 test/verify_links.py [grader ref cid lid] (fork :8547 with grader from test/grader_fork.sh, server :8761)
import json,base64,asyncio,sys
from playwright.async_api import async_playwright
A=sys.argv[1:5] or ["0xf2a544F43EF394519B38d7bEBF5Cd0CAd7BAe41a","15","18","0"]; G=A[0]; REF,CID,LID=int(A[1]),int(A[2]),int(A[3])
def k(l): return base64.urlsafe_b64encode(json.dumps(l).encode()).decode().rstrip("=")
base={"t":"anything","i":["a","b","cin"],"o":["sum","cout"],"max":14,"cid":REF,"g":G,"lid":LID}
B="http://127.0.0.1:8761/?rpc=http://127.0.0.1:8547#/verify?lab="
cases=[("ok",base,CID),("forged",{**base,"max":99},CID),("xss",{**base,"cid":"<img src=x onerror=alert(1)>"},CID),("nograder",{k2:v for k2,v in base.items() if k2 not in("g","lid")},CID)]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    for n,l,c in cases:
      await pg.goto("about:blank"); await pg.goto(B+k(l)+f"&cid={c}"); await pg.wait_for_timeout(3500)
      print(n,"|",(await pg.inner_text("main"))[:260].replace("\n"," | "))
      if n=="ok": await pg.screenshot(path="shots/verify.png",full_page=True)
    print("errs",errs); await b.close()
asyncio.run(main())
