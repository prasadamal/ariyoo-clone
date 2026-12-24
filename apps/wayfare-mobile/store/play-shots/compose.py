import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance, ImageChops
W,H=1080,1920
RAW='/home/claude/ariyoo-clone/apps/wayfare-mobile/store/play-shots/raw/'
PH='/home/claude/wf/photos/'
OUT='/home/claude/wf/out/'
def font(sz,w):
    f=ImageFont.truetype('/home/claude/fonts/Inter.ttf',sz); f.set_variation_by_axes([32,w]); return f
def cover(im,w,h,fx=.5,fy=.5):
    s=max(w/im.width,h/im.height); im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS)
    x=round((im.width-w)*fx); y=round((im.height-h)*fy); return im.crop((x,y,x+w,y+h))
def lerp(a,b,t): return tuple(round(a[i]+(b[i]-a[i])*t) for i in range(len(a)))
def vgrad(stops):
    g=Image.new('RGBA',(1,H))
    for y in range(H):
        t=y/(H-1)
        for (p0,c0),(p1,c1) in zip(stops,stops[1:]):
            if p0<=t<=p1: g.putpixel((0,y),lerp(c0,c1,(t-p0)/(p1-p0 or 1))); break
    return g.resize((W,H))
def rr(size,r):
    m=Image.new('L',(size[0]*2,size[1]*2),0); ImageDraw.Draw(m).rounded_rectangle((0,0,size[0]*2-1,size[1]*2-1),r*2,fill=255); return m.resize(size,Image.LANCZOS)
def background(photo,tint,fx=.5,fy=.5,blur=9):
    bg=cover(Image.open(PH+photo+'.jpg').convert('RGB'),W,H,fx,fy).filter(ImageFilter.GaussianBlur(blur))
    bg=ImageEnhance.Color(bg).enhance(1.35).convert('RGBA')
    r,g,b=tint
    bg.alpha_composite(vgrad([(0,(r,g,b,225)),(.15,(r,g,b,185)),(.3,(r,g,b,70)),(.6,(r,g,b,25)),(1,(r,g,b,60))]))
    return bg
def compose(name,raw,photo,tint,lines,crop=0,fx=.5,sw=888,top=336,size=80):
    c=background(photo,tint,fx)
    d=ImageDraw.Draw(c); f=font(size,800); lh=round(size*1.1); y=(top-lh*len(lines))//2+6
    for l in lines:
        w=d.textlength(l,font=f); d.text(((W-w)/2,y),l,font=f,fill=(255,255,255)); y+=lh
    s=Image.open(RAW+raw+'.png').convert('RGB')
    if crop: s=s.crop((0,crop,s.width,s.height))
    s=s.resize((sw,round(s.height*sw/s.width)),Image.LANCZOS); x=(W-sw)//2
    m=rr(s.size,62)
    sh=Image.new('RGBA',(W,H+400)); sh.paste((10,0,25,150),(x,top+26),m); c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(34)).crop((0,0,W,H)))
    rim=Image.new('RGBA',(W,H+900)); rm=rr((sw+6,s.height+6),65); rim.paste((255,255,255,110),(x-3,top-3),rm); c.alpha_composite(rim.crop((0,0,W,H)))
    lay=Image.new('RGBA',(W,H+900)); lay.paste(s,(x,top),m); c.alpha_composite(lay.crop((0,0,W,H)))
    c.convert('RGB').save(OUT+name+'.png',optimize=True); return OUT+name+'.png'
def banner():
    bw,bh=1024,500
    c=cover(Image.open(PH+'nubra.jpg').convert('RGB'),bw,bh,.5,.6); c=ImageEnhance.Color(c).enhance(1.12).convert('RGBA')
    g=Image.new('RGBA',(bw,1))
    for x in range(bw):
        t=min(1,max(0,(x-330)/420)); g.putpixel((x,0),(43,6,84,round(225*(1-t)+20*t)))
    c.alpha_composite(g.resize((bw,bh)))
    A='/home/claude/ariyoo-clone/apps/wayfare-mobile/assets/'
    m=Image.open(A+'logo-mark.png').convert('RGBA'); m=m.crop(m.getbbox())
    # white lines, the orange dot stays
    px=m.load()
    for y in range(m.height):
        for x in range(m.width):
            r,gg,b,a=px[x,y]
            if a and not (r>200 and gg>110): px[x,y]=(255,255,255,a)
    m=m.resize((round(m.width*40/m.height),40),Image.LANCZOS); c.alpha_composite(m,(64,92))
    d=ImageDraw.Draw(c); d.text((64+m.width+16,90),'Wayfare',font=font(34,800),fill='white')
    y=160
    for l in ['The trip journal','that works with','no signal.']:
        d.text((62,y),l,font=font(58,900),fill=(255,190,110) if l.startswith('no') else 'white'); y+=62
    d.text((64,y+18),'Moments, photos, voice notes, your route',font=font(21,500),fill=(240,232,250))
    d.text((64,y+48),'and your spends, all in one place.',font=font(21,500),fill=(240,232,250))
    c.convert('RGB').save(OUT+'feature-graphic-1024x500.png')
if __name__=='__main__': banner()
