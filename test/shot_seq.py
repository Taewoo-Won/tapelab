import json,base64,asyncio,sys
# Sequential lab pages on a fork. usage: python3 test/shot_seq.py <taped counter cid> [outdir] — server on :8762, anvil fork on :8548
CID=int(sys.argv[1]); OUT=sys.argv[2] if len(sys.argv)>2 else "/tmp/c9x/shots"
from playwright.async_api import async_playwright
lab={"t":"Lab 6 · 2-bit counter with enable","d":"Count while en = 1, hold while en = 0.","i":["en"],"o":["c0","c1"],"s":["q0","q1"],"max":16,"cid":CID}
k=base64.urlsafe_b64encode(json.dumps(lab,ensure_ascii=False).encode()).decode().rstrip("=")
B="http://127.0.0.1:8762/?rpc=http://127.0.0.1:8548"
pages=[("seq_practice",B+"#/lab?n=5"),("seq_chain",B+"#/lab?lab="+k),("seq_verify",B+"#/verify?lab="+k+"&cid="+str(CID)),("seq_grade",B+"#/grade?lab="+k+"&cids=s1:"+str(CID))]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page(viewport={"width":1280,"height":860})
    errs=[];pg.on("pageerror",lambda e:errs.append(str(e)));pg.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    for n,u in pages:
      await pg.goto(u); await pg.wait_for_timeout(4000); await pg.screenshot(path=f"{OUT}/{n}.png",full_page=True)
      print(n, (await pg.inner_text("main"))[:260].replace("\n"," | "))
    print("errors",errs[:5]); await b.close()
asyncio.run(main())
