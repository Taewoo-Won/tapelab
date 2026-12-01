import json,base64,asyncio,sys
# usage: python3 test/shot.py <ref> <good> <buggy> <grader> [outdir]
# grader_fork.sh 가 createLab(ref,16) — max 를 맞춰야 verify 가 "link was edited" 로 거절하지 않음
REF,GOOD,BUG,GR=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
OUT=sys.argv[5] if len(sys.argv)>5 else "/tmp/c9x/shots"
from playwright.async_api import async_playwright
lab={"t":"Lab 3 · One-bit full adder","d":"Build sum and carry-out from three inputs.","i":["a","b","cin"],"o":["sum","cout"],"max":16,"cid":REF,"g":GR,"lid":0}
k=base64.urlsafe_b64encode(json.dumps(lab,ensure_ascii=False).encode()).decode().rstrip("=")
B="http://127.0.0.1:8761/?rpc=http://127.0.0.1:8547"
pages=[("home",B+"#/"),("lab_practice",B+"#/lab"),("lab_chain",B+"#/lab?lab="+k),("grade",B+"#/grade?lab="+k+"&cids=good:"+str(GOOD)+",buggy:"+str(BUG)+",copy:"+str(REF)+""),("verify",B+"#/verify?lab="+k+"&cid="+str(GOOD)),("new",B+"#/new")]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page(viewport={"width":1280,"height":860})
    errs=[];pg.on("pageerror",lambda e:errs.append(str(e)));pg.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    for n,u in pages:
      await pg.goto(u); await pg.wait_for_timeout(3500); await pg.screenshot(path=f"{OUT}/{n}.png",full_page=True)
      print(n, (await pg.inner_text("main"))[:160].replace("\n"," | "))
    print("errors",errs[:5]); await b.close()
asyncio.run(main())
