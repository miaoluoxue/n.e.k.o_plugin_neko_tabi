# Bake the original Four Realms height field (NumPy and OpenCV).
from pathlib import Path
import cv2
import numpy as np
import json
root = Path(__file__).resolve().parents[1] / 'data/world'
rng=np.random.default_rng(423);N=1471; z,x=np.mgrid[-7350:7351:10,-7350:7351:10].astype('f')
def noise(n):return cv2.resize(rng.normal(size=(n,n)).astype('f'),(N,N),interpolation=cv2.INTER_CUBIC)
q=noise(40)*.52+noise(90)*.27+noise(180)*.16+noise(430)*.08+noise(800)*.03
u=x+noise(18)*146+noise(57)*52+noise(180)*15;v=z+noise(20)*127+noise(57)*49+noise(160)*17
def g(cx,cz,w,h):return np.exp(-((u-cx)/w)**2-((v-cz)/h)**2)
# A broken northern ridge, fjords and glacier shelf.
ridge=np.exp(-((v+4840+510*np.sin(u/880)+.07*u)/690)**2-(u/3700)**4); ice=g(2540,-4300,2160,1890); west=g(-4650,-1000,1690,3740);east=g(4580,-350,1490,2350); south=g(-1250,4480,3710,1640)
h=-94+300*g(-1150,-4620,3360,1720)+264*ice+ridge*(440+q*128+90*np.cos(u/209))+west*254+east*186+south*162+126*g(-4110,-4050,1550,2000)+122*g(-3480,2990,1640,2410)+110*g(-4810,3940,1090,1240)
h+=g(-4700,-3020,1420,1420)*(257+q*97)-g(-4940,-3150,430,740)*280
h-= 172*np.exp(-((u+4360+340*np.sin(v/510))/161)**2-(v/2090)**4)
h+=g(-5000,860,1480,1960)*(64*np.sin(v/270+u/342)+59*q)
h+=g(4510,-860,1000,1440)*(158+q*75)-g(4550,440,595,510)*163
h+=g(130,4150,2210,1190)*(35*np.cos(u/295+v/163)+15*q)+112*g(-300,3780,940,710)
h+=q*(13+np.clip(h/7,0,38))+noise(17)*13
for cx,cz,w,k,H in [(3520,2510,820,620,155),(4370,3320,646,434,171),(5330,4140,820,970,219),(3470,5440,650,430,132),(1950,5940,640,420,139),(6030,1990,530,880,174),(6300,-2020,460,635,202),(-5720,5530,740,460,166),(-5310,-5390,790,665,221),(-6130,-4680,380,410,149),(5100,-5610,710,430,205)]:h+=g(cx,cz,w,k)*H
h-=g(5390,4100,370,390)*191
uu=x+noise(47)*45+noise(111)*19+noise(275)*9;vv=z+noise(48)*47+noise(124)*21+noise(342)*8
for X,Z,W,H,A in [(-2070,-2320,590,665,196),(-1320,-2100,380,285,130),(-520,-2540,560,685,225),(300,-1780,430,288,157),(1230,-2100,580,490,180),(2140,-1540,423,380,165),(2630,-1200,430,320,111),(2700,195,265,312,138),(3060,590,342,235,152),(2080,1670,510,460,146),(1590,2200,320,316,136),(860,1760,528,355,137),(560,2400,321,438,146),(-230,1470,455,325,149),(-740,1940,474,515,134),(-1570,1660,385,590,188),(-2230,1060,440,388,176),(-2650,-200,290,390,177),(-2830,-1350,430,530,174),(-1850,2430,413,440,156)]:
 h+=A*np.exp(-((uu-X)/W)**2-((vv-Z)/H)**2)
for X,Z in [(-900,-1800),(-180,-1660),(930,-1540),(2010,-2030),(1790,1240),(1470,1540),(2120,2250),(210,1250),(-920,1070),(-1440,1130),(-2030,1940),(-2490,590),(2550,-465)]:h+=136*np.exp(-((uu-X)/178)**2-((vv-Z)/126)**2)

prev=h
rng=np.random.default_rng(423)
q=noise(40)*.52+noise(90)*.27+noise(180)*.16+noise(430)*.08+noise(800)*.03
u=x+noise(18)*146+noise(57)*52+noise(180)*15;v=z+noise(20)*127+noise(57)*49+noise(160)*17
u=x+55*noise(37)+18*noise(104)+6*noise(310);v=z+44*noise(48)+19*noise(93)+7*noise(270)
# Continental spine and cross ranges
land=48+24*q+13*noise(22)+9*np.sin(u/127)*np.cos(v/174)
for X,Z,W,H,A in [(-1630,-850,535,640,275),(-1190,-1250,410,620,265),(-790,-1660,390,700,295),(-600,-2280,340,600,285),(620,-1020,370,580,210),(1190,-720,550,280,135),(1740,350,350,510,154),(-1190,480,470,300,130),(-1440,1000,540,510,142),(-1870,1440,630,530,125),(-340,800,365,310,65),(650,1360,800,410,50),(-1600,-800,200,205,-280),(-370,-1140,230,600,-60),(-1960,360,430,580,-122),(2140,-630,550,280,-112),(1000,140,325,195,-85),(1500,1120,360,490,-132),(-360,1440,290,500,-115),(1100,-1800,480,380,-134),(-2010,-1690,265,490,-155),(2250,1710,650,330,-155),(-2640,-550,445,640,-138)]:land+=g(X,Z,W,H)*A
land+=np.maximum(land-75,0)*(.16*q+.09*noise(100)+.065*noise(207));land+=35*g(-1200,300,740,520)*np.sin(u/69+v/127)
b=np.clip((np.maximum(abs(u)/3160,abs(v)/3100)-.66)/.33,0,1);b=b*b*(3-2*b);h=land*(1-b)+prev*b
# Anchor town terraces, then cut rivers and lake arms into the old interior
for X,Z,H,R in [(-2160,-459,53,200),(2220,92,26,175),(300,292,38,110),(205,-125,43,135),(-456,132,46,90),(-20,-540,94,100)]:
 t=np.clip((np.hypot(x-X,z-Z)-R*.48)/R,0,1);h=H+(h-H)*t*t*(3-2*t)
def channel(points,width,depth,bank):
 m=np.ones(h.shape,np.uint8);cv2.polylines(m,[np.int32(np.array(points)/10+735)],False,0,1);r=cv2.distanceTransform(m,cv2.DIST_L2,5)*10;r=cv2.remap(r,(x+.23*(u-x))/10+735,(z+.28*(v-z))/10+735,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);k=np.clip((r-width)/bank,0,1);h[:]=np.minimum(h,-depth+np.maximum(r-width,0)*.55+k*k*570)
channel([(-2140,-2080),(-1920,-1360),(-1750,-1130),(-1590,-827),(-1400,-686),(-1130,-520),(-946,-201),(-670,-88),(-490,-174),(-302,-110),(-220,45),(-126,298),(35,550),(201,650),(535,629),(786,460),(1020,152),(1310,52),(1410,-170),(1600,-230),(1910,-510),(2260,-580)],21,9,470)
channel([(139,645),(79,904),(-125,1080),(-298,1370),(-350,1690)],31,8,415)
channel([(1056,161),(1168,341),(1190,599),(1400,976),(1510,1300)],18,8,360)
channel([(-392,-1110),(-213,-881),(-347,-564),(-301,-107)],14,6,370)
for X,Z,W,H in [(143,612,347,145),(23,734,145,175),(976,172,240,142),(-1600,-820,124,121)]:h=np.minimum(h,1100-1124*g(X,Z,W*6.3,H*6.3))
# Twin Falls: a raised cirque drains south over a 10 m wide cliff lip.
lakes = json.loads((root / 'lakes.json').read_text(encoding='utf-8'))
lake = lakes['twin_falls']
lip = lake['z'] + lake['hd']
level = lake['level']
dx = x - lake['x']
r=np.hypot(dx/152,(z-lake['z']+20)/126)
edge=np.maximum(abs(dx)-lake['hw']-30,np.maximum(lake['z']-lake['hd']-30-z,z-lip-10))
k=np.clip(1-edge/105,0,1)
crest=level+18+q*8+np.maximum(0,r-1)*24
basin=level-8+np.clip((r-.72)*72,-10,90)
outlet=level-12+np.maximum(0,abs(dx)-19)*1.8
upper=np.minimum(crest,basin)
upper=np.where(z>=lake['z']-20,np.minimum(upper,outlet),upper)
lower=np.minimum(h,np.hypot(dx,z-lip-27)*.46-36)
# Break up the cliff beyond the central spillway.
shoulder=np.clip((abs(dx)-32)/75,0,1)
ledge=shoulder*(27*np.sin(dx/24)+10*np.cos(dx/11)+19*q)
wall=np.clip((lip+10-z+ledge)/(10+shoulder*24),0,1)
upper+=shoulder*np.maximum(0,1-abs(z-lip)/150)*(29*np.sin(dx/32)+15*q)
h+=(lower+(upper-lower)*wall-h)*k
# Terrace the house and existing gates without flattening the wider landscape.
def terrace(X,Z,Y,R):
    t=np.clip((np.hypot(x-X,z-Z)-R)/(R+14),0,1)
    h[:]=Y+(h-Y)*t*t*(3-2*t)
for node in json.loads((root/'teleports.json').read_text(encoding='utf-8')):
    X,Z=node['x'],node['z']
    height=h[round((Z+7350)/10),round((X+7350)/10)]
    terrace(X,Z,max(4,float(height)),16)
for p in [(300,292,38,44),(205,-125,43,49),(40,252,28,17),(-333,-942,14,19),(-2480,-4630,852,18)]:
    terrace(*p)
upstream=h[z<=lip].copy()
channel([(-400,-980),(-314,-978),(-250,-935),(-213,-881),(-347,-564),(-301,-107)],18,7,160)
h[z<=lip]=upstream
terrace(-333,-942,14,12)
# Match the original city walls and the raised cathedral district after river cuts.
def town_grade(X, Z, outline, level, apron, blend):
    wall = np.array(outline, np.float32)
    for j, i in zip(*np.where((abs(x-X) < 450) & (abs(z-Z) < 450))):
        point = (float(x[j,i]-X), float(z[j,i]-Z))
        distance = -cv2.pointPolygonTest(wall, point, True)
        if distance >= apron + blend:
            continue
        # Keep a narrow coastal shelf but cut back the uphill side gradually.
        width = min(blend, 48) if h[j,i] < 0 else min(blend, 48 + h[j,i]*2)
        t = min(1, max(0, (distance-apron)/width))
        h[j,i] = level + (h[j,i]-level)*t*t*(3-2*t)

bell_wall = [
    (-24,66),(16,61),(36,54),(61,43),(100,38),(140,30),(180,16),(212,-12),
    (232,-52),(234,-95),(214,-126),(178,-142),(150,-152),(112,-186),(70,-228),
    (20,-244),(-35,-240),(-90,-228),(-140,-205),(-180,-172),(-210,-132),
    (-226,-88),(-228,-44),(-214,-4),(-188,26),(-150,46),(-110,56),(-75,58),(-47,55),
]
town_grade(-2160, -520, bell_wall, 30, 22, 175)
core_radius = np.hypot(x+2160, z+670)
t = np.clip((core_radius-74)/10, 0, 1)
h[core_radius < 84] = (46 - 16*t*t*(3-2*t))[core_radius < 84]
town_grade(2220, 48, [(-37,-35),(35,-35),(35,44),(-37,44)], 19, 15, 85)
# Check the actual quantized wet cells, not just the drawn river centre lines.
_,labels=cv2.connectedComponents((h < -0.04).astype('uint8'), connectivity=4)
for X,Z in [(-400,-980),(-347,-564),(-301,-107),(143,612),(976,172),(-350,1690)]:
    assert labels[round(735+Z/10),round(735+X/10)] == labels[0,0] != 0
assert np.isfinite(h).all() and h.max()<1200
np.rint(h*16).astype('<i2').tofile(root/'realms.i16')
print(h.shape,h.min(),h.max())
