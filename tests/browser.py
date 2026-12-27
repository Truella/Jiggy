from playwright.sync_api import sync_playwright
pw=sync_playwright().start()
browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
def page():
 p=browser.new_page(viewport=dict(width=1280,height=850))
 p.on('pageerror',lambda err: print(err))
 p.set_default_timeout(5000)
 p.goto('http://localhost:3000')
 return p
def inspect(p):
 p.add_init_script("""window.WebSocket = class extends WebSocket { constructor(...args){super(...args);this.addEventListener('message',e=>{window.msg=JSON.parse(e.data); if(msg.b)window.pieces=msg.b})}}""")
 p.reload()
def points(p,pc):
 r=p.locator('canvas').bounding_box()
 w,h=r['width'],r['height']
 s=min(w/8.36,h/4.76)
 x=r['x']+w/2-s*3.68+s/2
 y=r['y']+h/2-s*1.82+s/2
 return x+s*pc['x'],y+s*pc['y'],x+s*pc['c'],y+s*pc['r']
def drag(p,pc):
 x,y,X,Y=points(p,pc)
 p.mouse.move(x,y);p.mouse.down();p.mouse.move(X,Y,steps=3);p.mouse.up()
for mode in ['Together','Race','Timed']:
 a=page();b=page();inspect(a);inspect(b)
 a.locator('.card').first.click();a.select_option('#mode',mode);a.click('#create');a.wait_for_selector('#copy')
 b.goto(a.url);b.click('#enter');a.click('#start');a.wait_for_timeout(3350)
 pcs=a.evaluate('pieces')
 assert pcs==b.evaluate('pieces')
 if mode=='Together':
  x,y,*_=points(a,pcs[0]);a.mouse.move(x,y);a.mouse.down()
  b.wait_for_function('msg.locks.length===1');drag(b,pcs[0]);a.mouse.up()
  b.wait_for_function('msg.locks.length===0')
  assert b.evaluate('msg.scores[1].score')==0
 for i,pc in enumerate(pcs):
  drag(a,pc)
  a.wait_for_function('msg.scores[0].score==='+str(i+1))
  if i==0:
   b.wait_for_function('msg.scores[0].score===1')
   assert b.evaluate('pieces[0].g===-1')==(mode=='Together')
 b.wait_for_selector('#result')
 print(mode,b.inner_text('#result'),flush=True)
 a.close();b.close()
p=page()
p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
p.context.set_offline(True);p.reload();p.locator('.card').first.click();p.click('#solo');p.wait_for_selector('canvas')
print('offline solo ok')
p=browser.new_page(viewport=dict(width=390,height=844),has_touch=True,is_mobile=True)
p.goto('http://localhost:3000')
p.locator('.card').first.tap()
pcs=p.evaluate("""async()=>{const {board}=await import('/engine.js');Date.now=()=>12345;return board(3,12345)}""")
p.tap('#solo')
cdp=p.context.new_cdp_session(p)
for pc in pcs:
 x,y,X,Y=points(p,pc)
 for typ,pts in [('touchStart',[dict(x=x,y=y)]),('touchMove',[dict(x=X,y=Y)]),('touchEnd',[])]:
  cdp.send('Input.dispatchTouchEvent',dict(type=typ,touchPoints=pts))
print(p.inner_text('#progress'))
p.wait_for_selector('#result',timeout=3000)
browser.close()
