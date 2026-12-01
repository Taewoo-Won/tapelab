# Demo recording on an anvil fork of X Layer mainnet (no real funds). A test wallet shim signs through the fork.
# usage: python3 test/demo.py <ref cid> <good cid> <buggy cid> <grader addr> <outdir>   (server on :8761, fork on :8547)
import json,base64,asyncio,sys
REF,GOOD,BUG,GR,OUT=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4],sys.argv[5]
from playwright.async_api import async_playwright
ACCT="0x7e57000000000000000000000000000000000c09"; RPC="http://127.0.0.1:8547"
B="http://127.0.0.1:8761/?rpc="+RPC
SHIM="""(()=>{const A='%s',R='%s';window.ethereum={isTestShim:true,request:async({method,params})=>{
 if(method==='eth_requestAccounts'||method==='eth_accounts')return[A];
 if(method==='eth_sendTransaction'){params=[Object.assign({gas:'0x1000000'},params[0])];}
 const r=await fetch(R,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const j=await r.json();if(j.error)throw new Error(j.error.message);return j.result;}};})();"""%(ACCT,RPC)
CAP="""(t)=>{let d=document.getElementById('cap');if(!d){d=document.createElement('div');d.id='cap';d.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1000px;background:rgba(15,23,42,.92);color:#fff;font:500 21px/1.4 system-ui,sans-serif;padding:12px 22px;border-radius:10px;z-index:9999;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.25)';document.body.appendChild(d);document.body.style.paddingBottom='150px';}d.style.display=t?'block':'none';d.textContent=t;}"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch()
    ctx=await b.new_context(viewport={"width":1280,"height":720},record_video_dir=OUT,record_video_size={"width":1280,"height":720})
    await ctx.add_init_script(SHIM); pg=await ctx.new_page()
    errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
    cap=lambda t: pg.evaluate(CAP,t); w=lambda s: pg.wait_for_timeout(int(s*1000))
    async def go(u,s=1.5): await cap(""); await pg.goto(u); await w(s)
    async def smooth(y): await pg.evaluate(f"window.scrollTo({{top:{y},behavior:'smooth'}})"); await w(1.2)
    # 1 problem
    await go(B+"#/",1); await cap("Digital-logic courses grade circuits with a TA's script. Students can't check it, and a grade can't be re-checked later."); await w(6)
    await cap("TapeLab: the lab's answer key is a circuit taped out on X Layer. Every design is graded by the TapeOut processor's own eval."); await w(6)
    # 2 instructor
    await go(B+"#/new",1); await cap("Instructor: point the lab at a reference circuit already on the processor, set a gate budget."); await w(2)
    await pg.check("input[value=chain]")  # 11/29: reference toggle hides the circuit id until "On-chain circuit" is chosen
    for sel,v in [("#t","Lab 3 · One-bit full adder"),("#d","Build sum and carry-out from a, b and carry-in."),("#i","a b cin"),("#o","sum cout"),("#max","14"),("#cid",str(REF)),("#g",GR),("#lid","0")]:
      await pg.fill(sel,""); await pg.locator(sel).press_sequentially(v,delay=18)
    await cap(f"Circuit #{REF} is the answer key. The optional TapeLabGrader contract records passes on chain."); await w(3)
    await pg.click("#mk"); await w(2); await cap("One link for students — no accounts, no server, no database."); await w(4)
    href=await pg.get_attribute("#out a.btn","href")
    # 3 student
    await go(B+href,3); await cap(f"Student: the expected column is read live from circuit #{REF} with eval — a free read-only call."); await w(5)
    await pg.fill("#src",""); await cap("Write the logic. The truth table re-runs on every keystroke.")
    await pg.locator("#src").press_sequentially("in a b cin\nout sum cout\nsum = a ^ b ^ cin\ncout = a & b",delay=45); await w(2)
    await cap("Two rows wrong: carry-out misses the case where the carry-in propagates. Tape-out stays locked."); await w(6)
    await pg.locator("#src").press_sequentially(" | (cin & (a ^ b))",delay=55); await w(2)
    await cap("All 8 rows match, 13 NAND gates under a budget of 14. The die shows each gate that will be burned."); await w(6)
    await pg.click("#tape"); await pg.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'})"); await cap("Tape out: one NAND transistor token is burned per gate and the circuit becomes an NFT on the processor."); await w(7)
    await pg.click("#sub2"); await pg.evaluate("setTimeout(()=>window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'}),2500)"); await cap("Record the grade: the grader contract calls eval on every row itself, checks the gate count and that the student owns the circuit."); await w(7)
    m=await pg.inner_text("#tx"); import re; cid=int(re.search(r"circuit #(\d+)",m).group(1))
    # gate golf: the same adder written in NANDs directly
    await pg.evaluate("window.scrollTo({top:0,behavior:'smooth'})"); await w(1); await pg.fill("#src","")
    await cap("Gate golf: every gate burns a token, so fewer is better. Written in NANDs directly, the same adder needs 9.")
    await pg.locator("#src").press_sequentially("in a b cin\nout sum cout\nn1 = a ~& b\ns1 = (a ~& n1) ~& (b ~& n1)\nn2 = s1 ~& cin\nsum = (s1 ~& n2) ~& (cin ~& n2)\ncout = n1 ~& n2",delay=30); await w(3)
    await pg.click("#tape"); await pg.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'})"); await w(6)
    m2=await pg.inner_text("#tx"); cid2=int(re.search(r"circuit #(\d+)",m2).group(1))
    # 4 gradebook
    lab=href.split("lab=")[1]
    await go(B+f"#/grade?lab={lab}&cids=you:{cid},you-v2:{cid2},student-b:{BUG},student-c:{REF}",6)
    await cap("Gradebook: TAs paste circuit ids. Each one is re-run through eval — correctness, gates, a gate-golf rank, and the closest structure in the class."); await w(6)
    await smooth(300); await cap(f"student-b missed two rows. student-c handed in the answer key itself (#{REF}): flagged for review, and the grader contract rejects byte-identical copies."); await w(6)
    # 5 verify
    await go(B+f"#/verify?lab={lab}&cid={cid}",5); await cap("The result link is the certificate. Anyone re-runs it: no login, no gas, no trust in TapeLab."); await w(7)
    await go(B+"#/lab?n=3",2); await cap("Six starter labs ship today, from a half adder to a 2-bit counter with latches — practice in the browser, then point a lab at an on-chain key."); await w(6)
    await go(B+"#/",1); await cap("TapeLab — logic labs that grade themselves on-chain. (Recorded on a local fork of X Layer mainnet.)"); await w(5)
    await cap(""); await w(0.5)
    print("errors",errs[:5],"cid",cid); v=pg.video; await ctx.close(); print("video",await v.path()); await b.close()
asyncio.run(main())
