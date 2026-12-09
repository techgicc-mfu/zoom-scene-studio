from PIL import Image, ImageDraw, ImageFont
import sys
W,H=128,64
def render(font_path,s1,s2,sz1,sz2):
    out=[[0]*W for _ in range(H)]
    def text(s,sz,y0,y1,spacing=1):
        f=ImageFont.truetype(font_path,sz)
        # measure
        ws=[f.getbbox(c) for c in s]
        tot=sum(b[2]-b[0] for b in ws)+spacing*(len(s)-1)
        im=Image.new('L',(W*2,H),0); d=ImageDraw.Draw(im)
        x=0
        for c,b in zip(s,ws):
            d.text((x-b[0],0),c,font=f,fill=255); x+=b[2]-b[0]+spacing
        bb=im.getbbox(); crop=im.crop(bb)
        # fit height
        h=y1-y0+1
        crop=crop.resize((crop.width*h//crop.height if False else crop.width, h),Image.NEAREST) if crop.height!=h else crop
        ox=(W-crop.width)//2
        for y in range(crop.height):
            for x in range(crop.width):
                if crop.getpixel((x,y))>128: out[y0+y][ox+x]=1
    text(s1,sz1,3,22,2)
    text(s2,sz2,26,45,2)
    return out
if __name__=="__main__":
    fp='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    out=render(fp,"SCENE","STUDIO",26,26)
    b=bytearray(W*8)
    for y in range(H):
        for x in range(W):
            if out[y][x]: b[(y//8)*W+x]|=1<<(y%8)
    open('boot_logo.bin','wb').write(b)
    sc=4
    img=Image.new('L',(W*sc,H*sc),20)
    for y in range(H):
        for x in range(W):
            if out[y][x]:
                for a in range(sc):
                    for c in range(sc): img.putpixel((x*sc+c,y*sc+a),230)
    # version line preview
    d=ImageDraw.Draw(img); d.text((W*sc//2-40,52*sc),"v0.9",fill=230)
    img.save('boot_logo.png')
