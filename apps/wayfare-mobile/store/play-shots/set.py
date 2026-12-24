import sys; sys.path.insert(0,'/home/claude/wf')
from compose import *
V=(66,10,120)
def make(m,tag):
    S=[('1-moments',m+'-trip17','nubra',(15,50,170),['Your trip, moment','by moment']),
       ('2-journeys',m+'-home4','varkala_gold',(170,45,20),['Every journey','in one place']),
       ('3-photos',m+'-photos0','pangong_flags',(190,20,80),['All your photos','from one trip']),
       ('4-route',m+'-route0','leh_town',(215,95,0),['See the route','you took']),
       ('5-plan',m+'-plan0','hagiang_road',(0,110,70),['Plan it','day by day']),
       ('6-budget',m+'-budget0','munnar_houses',(75,10,130),['Know what the','trip costs']),
       ('7-diary',m+'-diary0','coffee',(150,70,30),['A diary for','ordinary days too']),
       ('8-wrapped','dark-wrap0','pangong_blue',(0,95,165),['Then look back','on all of it'])]
    return [compose(tag+n,r,p,t,l) for n,r,p,t,l in S]
def sheet(fs,out,w=300):
    h=w*16//9; s=Image.new('RGB',(len(fs)*(w+16)+16,h+32),'white')
    for i,f in enumerate(fs):
        im=Image.open(f).convert('RGB').resize((w,h),Image.LANCZOS); s.paste(im,(16+i*(w+16),16),rr((w,h),14))
    s.save(out)
if __name__=='__main__':
    fs=make('light',''); sheet(fs,'/tmp/final.png',300)
