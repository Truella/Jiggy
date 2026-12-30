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
 p.add_init_script("""window.WebSocket = class extends WebSocket { constructor(...args){super(...args);window.peer=this;this.addEventListener('message',e=>{if(JSON.parse(e.data).cursor!==undefined){window.remote=JSON.parse(e.data);return;}window.msg=JSON.parse(e.data); if(msg.swept!==undefined||msg.denied)return; if(msg.b)window.pieces=msg.b;for(const [id,x,y,g,tray] of msg.changes||[])Object.assign(pieces[id],{x,y,g,tray})})}}""")
 p.reload()
def points(p,pc):
 r=p.locator('.stage canvas').bounding_box()
 s=min(r['width'],r['height'])/3.2
 x=r['x']+r['width']/2-s
 y=r['y']+r['height']/2-s
 if pc['tray']:
  btn=p.get_by_role('button',name='Piece '+str(pc['id']+1),exact=True)
  btn.scroll_into_view_if_needed()
  box=btn.bounding_box()
  return box['x']+box['width']/2,box['y']+box['height']/2,x+s*pc['c'],y+s*pc['r']
 return x+s*pc['x'],y+s*pc['y'],x+s*pc['c'],y+s*pc['r']
def drag(p,pc):
 x,y,X,Y=points(p,pc)
 p.mouse.move(x,y);p.mouse.down();p.mouse.move(X,Y,steps=3);p.mouse.up()
def check_table():
 p=page()
 p.locator('.card').first.click()
 p.click('#solo')
 p.wait_for_selector('#tray button:visible')
 p.click('#feedback')
 assert 'volume-x' in p.inner_html('#feedback')
 p.click('#feedback')
 r=p.locator('.stage canvas').bounding_box()
 s=min(r['width'],r['height'])/3.2
 for i in [0,3,8]:
  x,y,X,Y=points(p,dict(id=i,c=0,r=i//3,tray=True))
  if i==8: X+=s;Y-=s
  else: X-=s
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x,y-16)
  assert p.locator('.lifting').evaluate('e=>getComputedStyle(e).opacity')=='0'
  if i==3:
   p.mouse.move(X-8,Y,steps=4)
   assert not p.locator('.liftedPiece').count()
   assert p.inner_text('#progress')=='0 / 9'
   p.mouse.move(X-8,Y+s*0.45,steps=4)
  else:
   p.mouse.move(X,Y,steps=4)
   box=p.locator('.liftedPiece').bounding_box()
   assert abs(box['x']+box['width']/2-X)<2 and abs(box['y']+box['height']/2-Y)<2
  p.mouse.up()
  assert not p.locator('.liftedPiece').count()
 assert p.locator('#tray button:visible').count()==6
 p.click('#brush')
 assert p.locator('#tray button:visible').count()==7
 p.click('#undoSweep')
 assert p.locator('#tray button:visible').count()==6
 p.click('#brush')
 assert p.locator('#tray button:visible').count()==7
 assert p.inner_text('#progress')=='0 / 9'
 drag(p,dict(x=-1,y=0.45,c=0,r=0,tray=False))
 assert p.inner_text('#progress')=='2 / 9'
 # Start with two separate pieces already on the table.
 for i in [1,4]:
  x,y,X,Y=points(p,dict(id=i,c=1,r=i//3,tray=True))
  p.mouse.click(x,y)
  p.mouse.click(X-s,Y+(i//3)*s)
 p.mouse.move(X-s,Y+s);p.mouse.down()
 p.mouse.move(X-s,Y+6,steps=5)
 p.mouse.move(X,Y+6,steps=5)
 assert p.inner_text('#progress')=='2 / 9'
 p.mouse.up()
 assert p.inner_text('#progress')=='4 / 9'
 p.close()
 print('Tray lift, off-grid assembly, sweep and group placement passed')
check_table()
def check_landscape():
 p=browser.new_page(viewport=dict(width=844,height=390),has_touch=True,is_mobile=True)
 p.set_default_timeout(5000)
 p.goto('http://localhost:3000')
 p.locator('.card').first.tap()
 p.get_by_role('button',name='400',exact=True).tap()
 p.tap('#solo')
 p.wait_for_selector('#tray button:visible')
 r=p.locator('.stage canvas').bounding_box()
 assert min(r['width'],r['height'])>=389
 cdp=p.context.new_cdp_session(p)
 def swipe(x,y,X,Y):
  for kind,points in [('touchStart',[dict(x=x,y=y)]),('touchMove',[dict(x=X,y=Y)]),('touchEnd',[])]:
   cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=points))
 p.tap("#expand")
 p.wait_for_selector("#drawer.expanded")
 p.locator('#tray button').first.tap()
 p.locator('#tray button').nth(1).tap()
 assert p.inner_text('#sendPieces')=='Send to board (2)'
 p.tap('#sendPieces')
 assert p.locator('#tray button:visible').count()==398
 p.tap('#brush')
 assert p.locator('#tray button:visible').count()==400
 tray=p.locator('#tray').bounding_box()
 x,y=tray['x']+36,tray['y']+160
 swipe(x,y,x,y-100)
 assert p.locator('#tray').evaluate('el=>el.scrollTop')>0
 assert p.locator('#tray button:visible').count()==400
 p.click('#shuffle')
 p.wait_for_function('document.querySelector("#tray").scrollTop===0')
 def piece():
  return p.get_by_role('button',name='Piece 1',exact=True)
 piece().scroll_into_view_if_needed()
 box=piece().bounding_box()
 cx,cy=r['x']+r['width']/2,r['y']+r['height']/2
 swipe(box['x']+box['width']/2,box['y']+box['height']/2,cx,cy)
 assert piece().is_hidden()
 swipe(cx,cy,x,y)
 assert piece().is_visible()
 p.click('#reference')
 p.set_viewport_size(dict(width=390,height=844))
 p.wait_for_function('document.querySelector("#tray").clientWidth>350')
 p.set_viewport_size(dict(width=740,height=310))
 p.wait_for_function('document.querySelector(".stage").clientHeight>=309')
 p.click('#picture button')
 assert p.locator('#tray').bounding_box()['x']>500
 p.close()
 print('Landscape touch scrolling, placement, return, multi-select and rotation passed')
check_landscape()
def check_creation():
 p=browser.new_page(viewport=dict(width=360,height=700),has_touch=True,is_mobile=True)
 p.set_default_timeout(6500)
 errors=[]
 p.on('pageerror',lambda e: errors.append(e))
 p.goto('http://localhost:3000')
 p.locator('.card').first.tap()
 assert p.is_visible('#solo') and p.is_hidden('#create')
 p.tap('#multi')
 assert p.is_hidden('#solo')
 p.get_by_role('button',name='400',exact=True).tap()
 p.select_option('#mode','Timed')
 p.fill('#nick','Sky')
 p.context.set_offline(True)
 p.tap('#create')
 assert 'offline' in p.inner_text('#networkStatus')
 assert p.inner_text('#create')=='Try again'
 assert p.evaluate('document.querySelector("dialog").scrollHeight<=document.querySelector("dialog").clientHeight')
 p.context.set_offline(False)
 # Simulate a slow handshake. Switching to solo must cancel the pending socket.
 p.evaluate("""window.RealSocket=WebSocket; window.WebSocket=class {
   constructor(){window.pending=this}
   close(){this.closed=true}
 };true""")
 p.tap('#create')
 p.get_by_text('Still connecting',exact=False).wait_for()
 assert p.is_disabled('#create')
 p.tap('#single')
 assert p.evaluate('pending.closed && !pending.onmessage')
 assert p.is_visible('#solo')
 p.tap('#multi')
 assert p.input_value('#mode')=='Timed' and p.input_value('#nick')=='Sky'
 assert p.inner_text('#sizes [aria-pressed=true]')=='400'
 # A sleeping host can reject several upgrades in a row before waking.
 p.evaluate("""window.failures=0;window.WebSocket=class {
   constructor(){if(++window.failures===5)window.WebSocket=RealSocket;setTimeout(()=>this.onclose({code:1006}),10)}
 };true""")
 p.tap('#create')
 p.get_by_text('Retrying automatically',exact=False).wait_for()
 p.wait_for_selector('#copy',timeout=30000)
 assert p.evaluate('window.failures')==5
 assert 'Sky' in p.inner_text('#guests')
 assert p.input_value('[aria-label=Pieces]')=='20'
 assert p.input_value('[aria-label="Game mode"]')=='Timed'
 assert not errors,errors
 p.close()
 print('Mobile creation, offline retry, cancellation and automatic recovery passed')
check_creation()
def check_join():
 host=page()
 host.locator('.card').first.click()
 host.click('#multi')
 host.click('#create')
 host.wait_for_selector('#copy')
 code=host.url.split('room=')[1]
 guest=browser.new_page(viewport=dict(width=360,height=740),has_touch=True,is_mobile=True)
 guest.set_default_timeout(5000)
 sockets=[]
 guest.on("websocket", lambda ws: sockets.append(ws))
 guest.goto('http://localhost:3000')
 guest.tap('#join')
 guest.tap('#enter')
 assert 'Enter a room code' in guest.inner_text('#codeError')
 assert guest.evaluate('document.activeElement.id')=='code'
 assert guest.get_attribute('#code','aria-invalid')=='true'
 assert guest.is_hidden('#codeHint')
 assert guest.evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth')
 for value in ['   ','1b2','12abcd7','xyzxyz']:
  guest.fill('#code',value)
  guest.press('#code','Enter')
  assert guest.inner_text('#codeError')
 assert not sockets
 guest.fill('#nick','Sky')
 guest.fill('#code','ABCDEF' if code!='ABCDEF' else '123456')
 assert not guest.inner_text('#codeError')
 guest.tap('#enter')
 guest.get_by_text('Room not found.',exact=False).wait_for()
 assert guest.input_value('#nick')=='Sky'
 guest.fill('#code',' '+code.lower()+' ')
 guest.press('#nick','Enter')
 guest.wait_for_selector('#ready')
 assert 'Sky' in guest.inner_text('#guests')
 guest.close()
 host.close()
 print('Mobile join validation, correction and keyboard submission passed')
check_join()
for mode in ['Together','Race','Timed']:
 a=page();b=page();inspect(a);inspect(b)
 a.locator('.card').first.click();a.click('#multi');a.select_option('#mode',mode);a.click('#create');a.wait_for_selector('#copy')
 b.goto(a.url);b.click('#enter');b.wait_for_selector('#ready')
 a.wait_for_selector('#start:enabled')
 assert b.evaluate('msg.scores[1].ready')
 if mode=='Timed':
  a.select_option('[aria-label=Minutes]','1')
  b.wait_for_function('msg.minutes===1')
  assert b.evaluate('msg.scores[1].ready')
 a.click('#start');a.wait_for_timeout(3350)
 if mode=='Timed':assert b.evaluate('msg.end-msg.start')==60000
 pcs=a.evaluate('pieces')
 assert pcs==b.evaluate('pieces')
 if mode=='Together':
  b.set_viewport_size(dict(width=740,height=310))
  b.wait_for_function('document.querySelector(".stage").clientHeight>=309')
  assert b.locator('#scores').bounding_box()['width'] <= b.locator('.stage').bounding_box()['x']
  b.set_viewport_size(dict(width=1280,height=850))
  a.click('#expand')
  for k in (1,2):
   a.get_by_role('button',name='Piece '+str(k),exact=True).click()
  a.click('#sendPieces')
  b.wait_for_function('!pieces[0].tray && !pieces[1].tray')
  x,y,*_=points(a,a.evaluate('pieces[0]'));a.mouse.move(x,y);a.mouse.down()
  b.wait_for_function('msg.locks.length===1')
  a.wait_for_timeout(100);a.mouse.move(x+20,y)
  b.wait_for_function('window.remote?.id===0')
  a.mouse.move(x,y)
  b.mouse.move(x,y);b.mouse.down();b.mouse.up();a.mouse.up()
  b.wait_for_function('msg.locks.length===0')
  b.click('#brush')
  a.wait_for_function('pieces.every(p=>p.tray)')
  assert b.evaluate('msg.scores[1].score')==0
  b.evaluate("""window.oldPeer=peer;window.recoveryShown=false;
    new MutationObserver(()=>{if(document.querySelector('#recoverStatus'))recoveryShown=true})
      .observe(document.querySelector('#content'),{childList:true});
    peer.close()""")
  b.wait_for_function('peer!==oldPeer && peer.readyState===1 && !document.querySelector("#game").inert')
  assert not b.evaluate('recoveryShown')
  a.wait_for_function('msg.scores[1].online')
  b.wait_for_selector('dialog',state='hidden')
  b.wait_for_selector('#tray button')
 for i,pc in enumerate(pcs):
  drag(a,pc)
  a.wait_for_function('msg.scores[0].score==='+str(i+1))
  if i==0:
   b.wait_for_function('msg.scores[0].score===1')
   assert b.evaluate('pieces[0].g===-1')==(mode=='Together')
 b.wait_for_selector('#result')
 print(mode,b.inner_text('#result'),flush=True)
 a.click('#rematch')
 b.wait_for_selector('#ready')
 assert b.evaluate('msg.scores.every(p=>p.score===0 && !p.ready)')
 a.wait_for_selector('#start:disabled')
 b.click('#ready')
 a.wait_for_selector('#start:enabled')
 a.click('#close');b.wait_for_selector('#start');a.close()
 b.click('#qr');b.wait_for_selector('#scan svg')
 b.close()
p=page()
p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
p.context.set_offline(True);p.reload();p.locator('.card').first.click();p.click('#solo');p.wait_for_selector('canvas')
print('offline solo ok')
p=browser.new_page(viewport=dict(width=390,height=844),has_touch=True,is_mobile=True)
p.goto('http://localhost:3000')
p.locator('.card').first.tap()
pcs=p.evaluate("""async()=>{const {board}=await import('/engine.js');Date.now=()=>12345;return board(3,12345)}""")
p.tap('#solo')
p.wait_for_selector('#tray button:visible')
p.evaluate('Date.now=()=>137345')
cdp=p.context.new_cdp_session(p)
p.tap('#edges')
assert p.locator('#tray button:visible').count()==8
def gesture(cx,cy,start,end):
 for kind,offsets in [('touchStart',start),('touchMove',end),('touchEnd',[])]:
  pts=[dict(id=i+1,x=cx+dx,y=cy) for i,dx in enumerate(offsets)]
  cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=pts))
def snapshot():
 return p.locator('.stage canvas').screenshot()
for pc in sorted(pcs,key=lambda pc:pc['id']==4):
 if pc['id']==4:
  assert p.is_disabled('#edges') and p.get_attribute('#edges','aria-pressed')=='false'
  assert p.locator('#tray button:visible').count()==1
 r=p.locator('.stage canvas').bounding_box()
 s=min(r['width'],r['height'])/3.2
 X=r['x']+r['width']/2+s*(pc['c']-1)
 Y=r['y']+r['height']/2+s*(pc['r']-1)
 button=p.get_by_role('button',name='Piece '+str(pc['id']+1),exact=True)
 button.scroll_into_view_if_needed()
 box=button.bounding_box()
 x,y=box['x']+box['width']/2,box['y']+box['height']/2
 for typ,pts in [('touchStart',[dict(x=x,y=y)]),('touchMove',[dict(x=X,y=Y)]),('touchEnd',[])]:
  cdp.send('Input.dispatchTouchEvent',dict(type=typ,touchPoints=pts))
 if pc['id']==0:
  cx,cy=r['x']+r['width']/2,r['y']+r['height']/2
  base=snapshot()
  gesture(cx,cy,[0],[45])
  assert snapshot()==base
  gesture(cx,cy,[-50,50],[-90,90])
  zoomed=snapshot()
  assert zoomed!=base and p.is_enabled('#minus')
  gesture(cx,cy,[0],[45])
  assert snapshot()!=zoomed
  gesture(cx,cy,[-100,100],[-35,35])
  assert p.is_disabled('#minus') and snapshot()==base
  print("fixed board, pinch and pan ok")
print(p.inner_text('#progress'))
p.wait_for_selector('#result',timeout=3000)
assert '2 min 05 sec' in p.inner_text('#details')
assert p.evaluate('JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith("times:"))]).Solo.best')==125
p.goto('http://localhost:3000')
p.tap('#mine')
p.tap('#completed')
assert p.inner_text('.badge')=='9 pcs · 100%'
p.locator('.card').first.tap()
assert p.locator('#sizes small').count()==1
assert '100%' in p.inner_text('#sizes button[aria-pressed=true]')
p.get_by_role('button',name='400',exact=True).tap()
p.tap('#solo')
p.wait_for_selector('#tray button')
assert p.locator('#tray button').count()==400
p.tap('#edges')
assert p.locator('#tray button:visible').count()==76
p.tap('#shuffle')
p.tap('#brush')
p.tap('#reference')
p.wait_for_selector('#picture .art')
p.tap('#picture button')
assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
print('400-piece tray and mobile controls ok')
browser.close()
