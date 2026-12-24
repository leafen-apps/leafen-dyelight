// What the graphics card draws: the room, glass with water in it, a stream,
// soft sprites. All of it is premultiplied, so that light adds with no alpha.
const noise = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// The room keeps its upper left, where the lantern hangs, whatever the shape of the screen.
vec2 roomAt(vec2 uv,vec2 fit){ return uv*fit*.97+.012; }
float fbm(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15; }
`;
const head = `#version 300 es
precision highp float;
`;

// A quad: its corners from 0 to 1 go to a box in pixels, turned about a point.
export const quadVertex = `${head}
layout(location=0) in vec2 corner;
uniform vec2 uView; uniform vec4 uBox; uniform vec4 uTurn;
out vec2 vAt; out vec2 vScreen;
void main(){
  vAt=corner; vec2 p=uBox.xy+corner*uBox.zw; vec2 d=p-uTurn.xy;
  p=uTurn.xy+vec2(d.x*uTurn.w-d.y*uTurn.z,d.x*uTurn.z+d.y*uTurn.w);
  vScreen=p/uView; gl_Position=vec4(vScreen.x*2.-1.,1.-vScreen.y*2.,0,1);
}`;

export const roomFragment = `${head}${noise}
in vec2 vAt; in vec2 vScreen; out vec4 color;
uniform sampler2D uPicture; uniform float uHas,uTime,uDay,uPrism,uHope,uDim,uTitle; uniform vec4 uMood; uniform vec2 uView,uFit,uDrift;
uniform vec3 uLights[9]; uniform int uLightCount; uniform float uBars[12]; uniform int uBarCount; uniform vec2 uArch; uniform vec2 uFeast;    // how long ago it began, and how much of it is left
uniform vec4 uGlow[12]; uniform vec3 uGlowHue[12]; uniform int uGlowCount;
void main(){
  vec2 uv=vScreen; float wide=uView.x/uView.y; vec3 c; vec2 s=roomAt(uv,uFit)+uDrift; float brass=0.;
  if(uHas>.5){ c=texture(uPicture,s).rgb;
    // The leaves outside stir; the window's bars stand still.
    vec3 c2=texture(uPicture,s+vec2(sin(uTime*.9+s.y*7.+s.x*3.),cos(uTime*.7+s.x*6.))*vec2(.0042,.0022)).rgb; c=mix(c,c2,smoothstep(.17,.08,c.r-c.b)*smoothstep(.17,.08,c2.r-c2.b)); brass=smoothstep(mix(.10,.26,uDay),mix(.34,.48,uDay),c.r-c.b);
    c=mix(c*vec3(.92,.95,1.),pow(c,vec3(.96))*vec3(1.05,1.08,1.08)+vec3(.006,.018,.022),uDay);
    // Where the glasses stand it is quieter.
    float still=smoothstep(.10,.34,uv.y)*smoothstep(1.02,.80,uv.y)*smoothstep(-.1,.25,uv.x)*smoothstep(1.1,.75,uv.x); c*=1.-mix(.30,.06,uDay)*still; }
  else c=mix(mix(vec3(.035,.085,.10),vec3(.34,.42,.41),uDay),mix(vec3(.02,.035,.045),vec3(.15,.21,.21),uDay),uv.y);
  // The lantern, up and to the left, breathes.
  float flick=1.+.06*sin(uTime*1.05)+.03*noise(vec2(uTime*1.7,3.))+.02*noise(vec2(uTime*5.,9.));
  float lamp=exp(-3.2*length((uv-vec2(-.02,.05))*vec2(wide,1.)));
  c*=mix(1.,flick,.30+lamp*.7);
  c+=mix(vec3(1.,.62,.28),vec3(1.,.88,.66),uDay)*lamp*.10*flick;
  c*=1.+uHope*mix(.30,.10,uDay);
  // By day the sun comes down through the panes in a few shafts, with the bars' shade between them.
  if(uDay>.01){ vec2 q=uv*vec2(wide,1.); float along=q.x*.80+q.y*.60, over=q.x*.60-q.y*.80; float beams=0.;
    for(int i=0;i<3;i++){ float f=float(i); float w=.085+.035*f; float at=-.02-.24*f+.012*sin(uTime*.16+f*2.); beams+=smoothstep(w,w*.25,abs(over-at))*(.75-.14*f); }
    beams*=smoothstep(1.35,.05,along)*(.80+.30*sin(uTime*.52+along*2.))*(.86+.14*noise(vec2(along*3.-uTime*.05,over*9.))); c+=vec3(1.,.86,.58)*beams*.075*uDay; c=mix(c,c*vec3(.90,1.02,1.05),uDay*(1.-min(1.,beams))*.6); }
  // Weather: rain down the panes, mist, moonlight, fireflies (which are sparks).
  if(uMood.x>.01){ float wet=0.;                       // far rain, in two depths, thin and slanting
    for(int i=0;i<2;i++){ float f=float(i); vec2 g=vec2((uv.x*wide+uv.y*.07)*(58.-20.*f),uv.y*(3.4-1.1*f)-uTime*(3.1+1.3*f)); float lane=floor(g.x); g.y+=hash(vec2(lane,f+1.))*17.; vec2 q=fract(g);
      wet+=smoothstep(.50,.0,abs(q.x-.5)*(5.-1.5*f))*smoothstep(.0,.25,q.y)*smoothstep(.62,.40,q.y)*step(.58,hash(vec2(lane,floor(g.y))))*(.5+.5*f); }
    c+=wet*uMood.x*mix(vec3(.045,.066,.075),vec3(.10,.11,.11),uDay)*(1.-.6*uv.y)*(1.-brass); c*=1.-.08*uMood.x; }
  if(uMood.y>.01){ float m=fbm(vec2(uv.x*wide*1.6-uTime*.035,uv.y*3.4+uTime*.012)); c=mix(c,mix(vec3(.20,.29,.31),vec3(.62,.70,.68),uDay),uMood.y*smoothstep(.35,.85,m)*.38*(1.-brass*.6)); }
  if(uMood.z>.01){ float k=(uv.x-.78)*wide+uv.y*.42; float beam=exp(-k*k*22.)+.6*exp(-pow(k+.24,2.)*60.); c+=mix(vec3(.18,.26,.36),vec3(.30,.27,.20),uDay)*beam*uMood.z*(1.-uv.y*.75)*(.85+.15*noise(vec2(uTime*.4,uv.x*3.))); }
  c*=1.-.16*uDim;
  // The water's light finds the brass of the window, and a little of the leaves.
  for(int i=0;i<uGlowCount;i++){ vec2 d=(uv-uGlow[i].xy)*vec2(wide,1.)/uGlow[i].z; float near=exp(-dot(d,d)); c+=uGlowHue[i]*near*uGlow[i].w*(brass*.42+.075+c*.55)*mix(1.,.55,uDay); }
  // The end: the panes turn to stained glass, one after another, each in a colour that was gathered.
  if(uFeast.y>.001&&uLightCount>0&&uBarCount>1){
    vec3 lit=vec3(0); float glassy=mix(1.-brass,1.,uDay);      // by day the sun is as yellow as the brass: the arches' own shape tells them apart
    for(int i=0;i<uBarCount-1;i++){
      float left=uBars[i], right=uBars[i+1]; if(s.x<left||s.x>right) continue;
      float x=(s.x-left)/(right-left)*2.-1.; float t=uFeast.x-.7*float(i)/float(uBarCount)-.22; if(t<=0.) continue;
      float rest=mix(1.12,mix(.74,.86,uDay),smoothstep(1.3,3.2,t));
      float arch=smoothstep(-.012,.012,s.y-(uArch.x+uArch.y*x*x))*smoothstep(1.,.93,abs(x));
      vec2 q=vec2(x*(right-left)*.5,s.y)*15.; vec2 g=vec2(q.x+q.y*.72,q.x-q.y*.72); vec2 cell=floor(g), f=abs(fract(g)-.5); float lead=smoothstep(.5,.445,max(f.x,f.y));
      float tile=hash(cell+float(i)*7.); int first=i%uLightCount, second=(i+1)%uLightCount; vec3 hue=mix(uLights[first],uLights[second],step(.80,tile)); hue=mix(hue,vec3(1.,.95,.82),step(.955,tile)*.6);
      // The colour climbs from the glasses' tops and spreads from piece to piece; each flares as it takes.
      vec2 middle=vec2((cell.x+cell.y+1.)*.5,(cell.x-cell.y)/1.44)/15.; float own=t-abs(middle.y-.30)*1.9-abs(middle.x/((right-left)*.5))*.12-tile*.14; float reach=smoothstep(0.,.10,own), rise=1.+.65*exp(-max(0.,own)*4.5);
      // Hand made glass: each piece thicker to one side, with seeds in it, and light along its lead.
      vec2 in_=fract(g); float bevel=.72+.42*in_.y-.20*in_.x+.10*noise(q*5.+tile*9.); float seed=smoothstep(.80,.95,noise(q*17.+tile*30.))*.22; float edge=smoothstep(.30,.445,max(f.x,f.y))*.22;
      hue=hue*(bevel+edge)+seed*hue;
      // Behind the glasses it stands back, so that the water stays the brightest.
      float back=smoothstep(.15,.33,uv.y)*smoothstep(1.02,.86,uv.y); hue=mix(hue,mix(vec3(dot(hue,vec3(.3,.59,.11))),hue,mix(.66,1.1,uDay))*mix(.58,.72,uDay),back);
      hue*=.86+.30*noise(vec2(uv.x*1.5-uTime*.13,uv.y*.9+uTime*.03)); hue=mix(vec3(dot(hue,vec3(.3,.59,.11))),hue,.88);
      lit+=hue*(.62+.62*tile)*lead*arch*rise*rest*reach*(exp(-s.y*1.25)*1.12+.08)*(1.+.10*sin(uTime*1.7+tile*20.));
    }
    c=mix(c,c*mix(.62,.30,uDay),uFeast.y*min(1.,dot(lit,vec3(.6)))*glassy)+lit*glassy*uFeast.y*mix(.74,.70,uDay); // And it falls into the room, in slanting shafts of the panes' colours.
    { vec2 q=uv*vec2(wide,1.); float over=q.x*.62-q.y*.78, along=q.x*.78+q.y*.62; float n=float(uBarCount-1); float lane=(over+.9)/(wide*.62+.9)*n; int which=int(floor(lane))%uLightCount; float w=abs(fract(lane)-.5);
      float shaft=smoothstep(.40,.12,w)*smoothstep(.10,.45,along)*smoothstep(1.7,.6,along)*smoothstep(.35,1.25,uFeast.x)*(.8+.2*noise(vec2(along*4.-uTime*.1,lane*3.))); c+=uLights[which]*shaft*uFeast.y*mix(.150,.115,uDay); }
    c+=mix(vec3(0.),vec3(.16,.11,.045),uDay)*uFeast.y*exp(-uv.y*2.2);
    c+=brass*vec3(1.,.72,.36)*uFeast.y*.16*smoothstep(.0,.5,uFeast.x)*smoothstep(3.,1.,uFeast.x);
  }
  if(uPrism>0.){
    float k=uv.x*.8+uv.y*.6; float w=k-uPrism*2.2+.5; float band=exp(-pow((w)*4.2,2.));
    vec3 rain=.5+.5*cos(6.283*(w*1.6+vec3(0.,.33,.67))); c+=rain*band*.30;
  }
  if(uTitle>.01) c*=1.-.46*uTitle*smoothstep(.44,.10,uv.y)*smoothstep(-.12,.10,uv.y)*smoothstep(.0,.22,uv.x)*smoothstep(1.,.78,uv.x);
  float v=length((uv-vec2(.5,.52))*vec2(.9,1.)); c*=1.-smoothstep(.42,.95,v)*mix(.5,.30,uDay);
  c+=(hash(vScreen*uView)-.5)/255.;
  color=vec4(c,1.);
}`;

// A glass and its water. vAt runs over a box a little larger than the glass;
// p is in glass widths, from the middle of its foot up.
export const glassFragment = `${head}${noise}
in vec2 vAt; in vec2 vScreen; out vec4 color;
uniform vec4 uSpan;               // where p starts, and how far it runs
uniform vec4 uShape;              // half its width, height, its bottom's radius, 1 for the little cup
uniform vec2 uUp,uUpIn;           // which way is up, as the glass leans, for its surface and for the borders under it
uniform int uCount; uniform float uLevel[8];
uniform vec3 uBase[8],uFrom[8],uInto[8]; uniform float uMixed[8]; uniform ivec2 uMarks[8];
uniform vec4 uSlosh;              // slope, ripple, its phase, how far it is swirled
uniform float uTime,uSeed,uLift,uFlash,uSeal,uDay,uMirror,uCue,uPixel;
uniform vec2 uHit; uniform float uGlint;      // where a stream strikes and how hard; a gleam going over the glass
uniform vec3 uLeft,uRight,uCueColor; uniform float uMarksOn;
uniform sampler2D uPicture; uniform float uHas; uniform vec2 uFit;

float shapeAt(vec2 p){ float w=uShape.x,R=uShape.z; float d;
  if(p.y<R){ vec2 q=vec2(max(abs(p.x)-(w-R),0.),p.y-R); d=length(q)-R; } else d=abs(p.x)-w;
  return max(d,p.y-uShape.y); }

float mark(int id,vec2 p){       // a drawing for each colour that can't be told by its hue
  vec2 g=p*4.2; float e=.11; float s;
  if(id==0){ s=abs(fract((g.x+g.y)*.72)-.5)-.12; return smoothstep(e,0.,s); }                              // red: slanting lines
  if(id==1){ vec2 f=fract(g+vec2(floor(g.y)*.5,0.))-.5; return smoothstep(e,0.,length(f)-.19); }           // yellow: dots
  if(id==2){ s=abs(fract(g.y*.8+.18*sin(g.x*3.2))-.5)-.10; return smoothstep(e,0.,s); }                    // blue: waves
  if(id==6){ vec2 f=fract(g*.8)-.5; return smoothstep(e,0.,abs(length(f)-.27)-.055); }                     // pink: rings
  if(id==7){ vec2 f=fract(g*.8+vec2(floor(g.y*.8)*.5,0.))-.5; f.y+=.08; s=max(abs(f.x)*.87+f.y*.5,-f.y)-.17; return smoothstep(e,0.,s); } // aqua: triangles
  if(id==8){ vec2 f=abs(fract(g*.8)-.5); s=min(max(f.x-.05,f.y-.26),max(f.y-.05,f.x-.26)); return smoothstep(e,0.,s); }  // pearl: crosses
  return 0.; }

void main(){
  vec2 p=uSpan.xy+vec2(vAt.x,1.-vAt.y)*uSpan.zw;
  float fade=1.;
  if(uMirror>0.){ fade=uMirror*smoothstep(.95,0.,p.y)*.9; }
  float w=uShape.x,H=uShape.y,wall=${"0.075"},px=uPixel;
  float d=shapeAt(p), inside=smoothstep(px,-px,d+wall);
  vec2 side=vec2(uUp.y,-uUp.x); float q=dot(p,side), upright=smoothstep(.55,.95,uUp.y);
  float dent=uHit.y*(-.62*exp(-pow((q-uHit.x)*8.5,2.))+.62*exp(-pow((abs(q-uHit.x)-.21)*10.,2.)))*upright;
  float ripple=dent+uSlosh.x*clamp(q,-.5,.5)*upright+uSlosh.y*sin(q*7.+uSlosh.z)+uSlosh.y*.5*sin(q*12.-uSlosh.z*1.3)+.006*sin(q*5.+uTime*1.3+uSeed);
  float h=dot(p,uUp);
  float top=uCount>0?uLevel[uCount-1]:-9.; float hr=h-ripple, hi=dot(p,uUpIn)-ripple*.6;
  vec3 light=vec3(0); float alpha=0.;
  float nx=clamp(p.x/(w-wall),-1.,1.), z=sqrt(max(0.,1.-nx*nx));

  // Behind: the back of the glass, and the room bent through its edges.
  float body=smoothstep(px,-px,d);
  float edge=smoothstep(.55,1.,abs(p.x)/w);
  if(body>0.){
    vec3 tint=mix(vec3(.55,.80,.86),vec3(.93,1.,.99),uDay);
    float a=.055+.11*edge+(uDay*.04);
    light+=tint*a*.55*body; alpha+=a*body;
    if(uHas>.5&&uMirror==0.){ vec2 s=roomAt(vScreen+vec2(-nx*.035,.0)*edge,uFit); vec3 bent=texture(uPicture,s).rgb; bent=mix(bent*.95,pow(bent,vec3(.84))*1.05+.02,uDay); light=mix(light,bent*1.05+tint*.02,.30*edge*body); alpha=max(alpha,.30*edge*body); }
  }

  // The water.
  int here=-1; float under=-9., cover=smoothstep(px,-px,hr-top);
  float bow=.060*z*upright;          // seen a little from above, a border runs lower in front
  if(cover>0.) for(int i=0;i<uCount;i++){ if(i==uCount-1||hi+bow<uLevel[i]){ here=i; break; } under=uLevel[i]-bow; }
  vec3 water=vec3(0); float wet=0.;
  float disc=uCount>0&&upright>0.?1.-smoothstep(.9,1.,sqrt(pow(q/(w-wall),2.)+pow((h-uSlosh.x*clamp(q,-.5,.5)-top)/.095,2.))):0.;
  if(uCount>0&&(here>=0||disc*upright>0.)){
    int k=here<0?uCount-1:here;
    vec3 base=uBase[k];
    if(uMixed[k]<1.){            // two inks turning into one
      float m=uMixed[k], foot=here>0?under:0., deep=clamp((top-hr)/max(.2,top-foot),0.,1.), t=uTime;
      float fall=smoothstep(0.,.30,m), lean=.10*sin(deep*5.-t*2.2+uSeed);
      vec2 s=vec2(p.x*1.25,p.y*.72); s+=.34*vec2(sin(p.y*2.3+t*1.5),cos(p.x*3.1-t*1.2)); vec2 bend=vec2(fbm(s*1.1+uSeed),fbm(s*1.1+4.7-t*.22)); float n=fbm(s+bend*2.1+vec2(0.,t*.30));
      // It goes down as a column where the stream strikes, spreads at the bottom and curls up the walls.
      float column=exp(-pow((p.x-lean)/(.085+.20*deep*deep),2.))*smoothstep(fall*1.25,fall*1.25-.28,deep), curl=smoothstep(.30,.95,abs(nx))*smoothstep(1.35-fall*1.1-m,1.6-fall-m,deep);
      float ink=clamp(column*(1.-smoothstep(.34,.7,m))+curl*.55*fall+smoothstep(.28,.86,n)*smoothstep(.12,.45,m),0.,1.);
      float meet=smoothstep(0.,.55,ink)*smoothstep(1.,.45,ink);                 // where the two touch they are the new colour already
      vec3 half_=(uFrom[k]+uInto[k])*.20+uBase[k]*.56; float turn=smoothstep(-.05,1.05,ink); vec3 two=turn<.5?mix(uFrom[k],half_,turn*2.):mix(half_,uInto[k],turn*2.-1.);
      float thread=smoothstep(.055,.0,abs(fbm(s*2.6+bend*3.1-vec2(0.,t*.55))-.5))*smoothstep(.08,.30,m)*smoothstep(1.,.62,m);
      float late=(m-.42)/.58; float clear=smoothstep(-.22,.22,late*1.32-(1.-deep)*.95-.20*(n-.5)-.12);       // and it clears from the bottom up
      two=mix(two,ink>.5?uFrom[k]:uInto[k],thread*.32);
      base=mix(mix(two,uBase[k],clamp(meet*(.55+m)+smoothstep(.25,.8,m)*.45,0.,1.)),uBase[k],clear); base+=uBase[k]*meet*.16; base+=(uBase[k]*.6+.22)*exp(-pow((1.-deep-(m-.80)/.20*1.25+.10)/.11,2.))*smoothstep(.78,.84,m);      // the new colour's light rises through it once
    }
    float up=here>0?clamp((hi-under)/max(.4,uLevel[k]-under),0.,1.):clamp(hi/max(.05,uLevel[0]),0.,1.);
    float border=here>0?smoothstep(.05,.0,hi-under):0.;
    if(border>0.) base=mix(base,mix(base,uBase[k-1],.5),border);
    // Four tones: a deep rim with its hue turned a little, the colour, the light held inside, the light that comes out.
    vec3 rim=base*base*.46*vec3(1.02,.86,.98)+base*.10; float heart=smoothstep(.30,.94,z); water=mix(rim,base,heart)*mix(.90,1.06,up);
    float down=clamp((top-hr)/max(1.4,top),0.,1.); water=mix(water,water*(base*.55+.28)*1.02,down*down*.62);       // deeper water, deeper colour
    float slant=p.x*.9+p.y*.42-.30-.55*sin(uSeed); water+=(base*.7+.10)*exp(-pow(fract(slant*.42+uTime*.018)-.5,2.)*42.)*.20*z;
    water+=base*(1.15-base*.35)*.40*exp(-pow((nx+.08)/.38,2.))*(.55+.45*sin(p.y*1.3+uSeed+uTime*.33));
    // The lantern's light comes in on the left and gathers against the far wall, and in the round of the bottom.
    float far=exp(-pow((nx-.66)/.13,2.))*smoothstep(.0,.35,hr-.05)*smoothstep(.02,.34,top-hr); water+=(base*.95+.16)*far*.42;
    float pool=exp(-dot(vec2((p.x-.10)/.24,(p.y-.26)/.14),vec2((p.x-.10)/.24,(p.y-.26)/.14))); float moon=length(vec2(p.x/(w-wall),(p.y-wall-(w-wall))/(w-wall))); water+=(base+.30)*pool*.40+(base*.8+.34)*smoothstep(.62,.80,moon)*smoothstep(.99,.86,moon)*smoothstep(.02,-.22,p.y-w)*smoothstep(-.5,.55,nx)*.62;      // a crescent where it gathers
    if(uHas>.5&&uMirror==0.){ vec3 thru=texture(uPicture,roomAt(vScreen+vec2(-nx*.045,.004),uFit)).rgb; water=mix(water,water*.70+(thru*1.5+.10)*(base*.8+.2),.27*z); }      // the window shows through, bent
    if(here>0){ float g=hi+bow-uLevel[here-1]; water*=1.-.20*exp(-pow((g-.055)/.045,2.)); water+=(base*.6+.30)*exp(-pow((g-.012)/.012,2.))*.42; }
    if(here>=0&&here<uCount-1){ float g=uLevel[here]-hi-bow; water*=1.-.26*exp(-g/.07); }
    float c1=sin(p.x*7.+sin(p.y*3.1+uTime*.7+uSeed)*1.5+uTime*.45), c2=sin(p.y*5.3-uTime*.5+p.x*2.4+uSeed*3.);
    // A slow grain, as of water that was stirred once and never quite forgot it.
    float swirl=noise(vec2(p.x*3.1+1.3*sin(p.y*1.7+uTime*.42+uSeed),p.y*1.9-uTime*.13+uSeed*5.)); water*=.88+.24*swirl;
    // Warm where the lantern's light comes in, dark and dense against the far wall.
    water*=1.-.40*smoothstep(.40,1.,nx); water+=vec3(.13,.075,.015)*exp(-pow((nx+.62)/.26,2.))*smoothstep(-.2,1.6,p.y);
    water+=(base*.8+.24)*pow(.5+.5*c1*c2,4.)*.20*z;                                  // slow light
    if(uMarksOn>0.){ float m=max(mark(uMarks[k].x,p),mark(uMarks[k].y,p+vec2(.03,.06)))*uMixed[k]; float dark=step(.55,dot(base,vec3(.3,.59,.11)));
      water=mix(water,mix(water*1.0+vec3(.42),water*.42,dark),m*.62*uMarksOn*z); }
    float skin=here>=0?smoothstep(.075,.0,top-hr):0.;
    water+=(base*.7+.3)*skin*.50*(1.-disc*upright);
    if(disc*upright>0.){ float back=smoothstep(-.06,.09,h-top); vec3 face=base*(1.0+.35*(1.-abs(nx)))+vec3(.16)+vec3(.25)*exp(-pow((nx+.35)*3.,2.))*back;
      water=mix(water,face,disc*upright); }
    // A few bubbles on their way up.
    for(int b=0;b<4;b++){ float f=float(b); float life=fract(uTime*(.05+.021*f)+hash(vec2(uSeed,f)));
      vec2 at=vec2((hash(vec2(f,uSeed+2.))-.5)*1.25*(w-.17)+.03*sin(uTime*2.+f*4.),mix(.18,max(.2,top-.03),life));
      float r=.020+.018*hash(vec2(f,3.)); float e=length(p-at); water+=(base*.4+.5)*(smoothstep(r,r-.012,e)-.75*smoothstep(r-.012,r-.026,e))*.75*(1.-smoothstep(.93,1.,life))*step(p.y,top); }
    if(uHit.y>.002) for(int b=0;b<7;b++){ float f=float(b); float life=fract(uTime*(1.25+.11*f)+f*.37); vec2 at=vec2(uHit.x+(hash(vec2(f,2.))-.5)*(.10+.42*life),top-.04-life*(.55+.40*hash(vec2(f,5.))));   // drawn down with it
      float r=.030-.012*life, e=length(p-at); water+=(base*.5+.5)*(smoothstep(r,r-.012,e)-.6*smoothstep(r-.010,r-.024,e))*.85*(1.-life)*min(1.,uHit.y*30.)*step(p.y,top); }
    wet=max(here>=0?cover:0.,disc*upright)*inside;
    water*=1.+uFlash*.9;
    water+=base*uSeal*.16;
    water*=mix(1.,.93,uDay);
    water=water/(1.+max(0.,max(water.r,max(water.g,water.b))-.92)*.55);     // bright, never burnt out
    light=mix(light,water,wet*.965); alpha=mix(alpha,1.,wet*.965);
  }

  // In front: the long light of the lantern, the far edge, the thick foot.
  if(body>0.){
    vec3 warm=mix(vec3(1.,.86,.68),vec3(1.,.99,.95),uDay);
    float tall=smoothstep(.12,.7,p.y)*smoothstep(H-.10,H-.5,p.y);
    float lamp=exp(-pow((p.x/w+.60)/.095,2.))*tall*(.62+.18*sin(p.y*1.7+uSeed));
    lamp+=exp(-pow((p.x/w+.38)/.035,2.))*tall*.22;
    float far=exp(-pow((p.x/w-.80)/.06,2.))*smoothstep(.2,1.4,p.y)*smoothstep(H-.1,H-.9,p.y)*.30;
    float rim=smoothstep(wall*1.25,.0,-d)*(1.-smoothstep(H-.04,H,p.y));
    float line=smoothstep(.030,.0,abs(d+.018))*(p.y<H-.02?1.:0.);
    float foot=exp(-pow((d+.05)/.03,2.))*smoothstep(uShape.z,.0,p.y);
    vec3 cool=mix(vec3(.50,.80,.90),vec3(.95,1.,1.),uDay);
    float lee=smoothstep(-.75,.75,p.x/w); vec3 sided=mix(warm*1.25,cool*mix(.50,.42,uDay),lee); vec3 g=warm*(lamp*.80)+cool*far*.55+sided*(rim*.13+line*mix(.40,.60,uDay)+foot*.44);
    float sweep=p.y+p.x*.7-(uGlint*1.5-.25)*H; g+=warm*exp(-pow(sweep/.16,2.))*.34*step(.001,uGlint)*(.4+.6*abs(p.x)/w);
    g+=uLeft*smoothstep(-.55,-1.,p.x/w)*.50*(1.-smoothstep(0.,H,p.y)*.5)+uRight*smoothstep(.55,1.,p.x/w)*.50*(1.-smoothstep(0.,H,p.y)*.5);
    light+=g*body; alpha=max(alpha,(lamp*.5+line*.45+foot*.25)*body);
    if(uDay>.5){ float ink=line*.22+smoothstep(.8,1.,abs(p.x)/w)*.10; light*=1.-ink*.5*body*(1.-wet); alpha=max(alpha,ink*body); }
  }
  // The lip.
  vec2 m=vec2(p.x/(w+.045),(p.y-H)/.115); float ring=length(m);
  float lip=smoothstep(.17,.0,abs(ring-1.))*step(abs(p.y-H),.2);
  float front=p.y<H?1.:.55;
  light+=mix(vec3(.72,.90,.95),vec3(1.),uDay)*lip*front*(.48+.42*exp(-pow((p.x/w+.55)*2.4,2.)));
  alpha=max(alpha,lip*front*.55);
  if(ring<1.&&p.y>H-.12){ light+=vec3(.55,.75,.8)*.035; }

  // Light it throws around itself, and the cue that it can take what is held.
  if(d>0.&&uMirror==0.){
    vec3 glow=vec3(0); if(uCount>0){ float over=smoothstep(.9,.0,h-top); glow=uBase[0]; for(int i=1;i<uCount;i++) glow=mix(glow,uBase[i],smoothstep(-.32,.32,h-uLevel[i-1])); glow*=over; }
    float reach=exp(-d*7.)*.11+exp(-d*2.4)*.024; vec2 box=vec2(1.-smoothstep(.75,1.,abs(vAt.x*2.-1.)),1.-smoothstep(.75,1.,abs(vAt.y*2.-1.)));
    light+=glow*reach*(1.+uFlash*3.+uSeal*.5+uLift*.5)*box.x*box.y*mix(1.,.22,uDay);
    light+=uCueColor*uCue*(exp(-d*13.)*.55+exp(-d*4.)*.12)*box.x*box.y; alpha=max(alpha,uCue*exp(-d*13.)*.22*uDay);
  }
  color=vec4(light,clamp(alpha,0.,1.))*fade;
}`;

export const streamFragment = `${head}${noise}
in vec2 vAt; out vec4 color;
uniform vec3 uBase; uniform float uTime,uHeadAt,uTailAt,uLong,uThick,uSide;
void main(){
  float y=vAt.y*uLong; float s=vAt.y; float x=(vAt.x-.5)*2.;
  float bend=uSide*(exp(-y*2.6)*.55); float wob=.045*sin(y*4.2-uTime*17.)*smoothstep(0.,1.5,y);
  float half_=uThick*mix(1.35,.50,1.-exp(-y*1.5))*(1.+.13*sin(y*7.-uTime*24.)+.07*sin(y*17.-uTime*38.));
  float nose=clamp((uHeadAt-s)*uLong/.16,0.,1.); half_*=mix(.62,1.,smoothstep(0.,.13,y)); half_*=smoothstep(uTailAt-.02,uTailAt+.30*step(.001,uTailAt)+.01,s)*(uHeadAt<1.02?sqrt(nose*(2.-nose))*(1.+.5*exp(-pow((nose-.75)/.4,2.))):1.);
  float e=abs(x+bend+wob)/max(half_,.001); float a=smoothstep(1.,.78,e); if(half_<.01) a=0.;
  float z=sqrt(max(0.,1.-e*e)); vec3 c=mix(uBase*uBase*.55+uBase*.12,uBase*1.12+.10,smoothstep(.15,.95,z))+vec3(.62)*exp(-pow((x+bend+wob)/max(half_,.001)+.4,2.)*14.)+uBase*uBase*.3;
  vec3 glow=uBase*exp(-max(0.,abs(x+bend)-half_)*5.)*.14*step(.01,half_)*(1.-abs(x));
  color=vec4(c*a+glow*(1.-a),a);
}`;

export const softFragment = `${head}
in vec2 vAt; out vec4 color; uniform vec4 uColor; uniform float uKind;
void main(){ vec2 p=vAt*2.-1.; float r=length(p); float a;
  if(uKind<.5) a=exp(-r*r*4.5)*smoothstep(1.,.75,r);                         // a pool of light
  else if(uKind<1.5) a=smoothstep(.12,.0,abs(r-.82))*smoothstep(1.,.95,r);   // a ring going out
  else if(uKind<2.5) a=exp(-p.x*p.x*9.)*(1.-vAt.y>0.?pow(vAt.y,1.4):0.);     // a shaft standing up
  else { vec2 g=vec2(vAt.x*4.2+vAt.y*1.1,vAt.x*4.2-vAt.y*1.1); vec2 f=abs(fract(g)-.5); a=smoothstep(.5,.36,max(f.x,f.y))*(.55+.45*sin(floor(g.x)*2.7+floor(g.y)*4.1))*smoothstep(0.,.2,vAt.y)*smoothstep(1.,.8,vAt.y)*smoothstep(1.,.7,abs(p.x)); }   // window light lying on the wood
  color=vec4(uColor.rgb*a,uColor.a*a); }`;

export const pictureFragment = `${head}
in vec2 vAt; out vec4 color; uniform sampler2D uPicture; uniform vec4 uPart; uniform vec4 uTint; uniform float uSway,uTime;
void main(){ vec2 uv=vAt; uv.x+=uSway*sin(uTime+vAt.y*2.)*(vAt.y*vAt.y); vec4 c=texture(uPicture,uPart.xy+uv*uPart.zw); if(uSway!=0.&&(uv.x<0.||uv.x>1.)) c=vec4(0);
  color=vec4(c.rgb*uTint.rgb,c.a)*uTint.a; }`;

// The rose window: its middle lights first, then the petals outwards, then the
// lights around its rim, one after another.
export const roseFragment = `${head}${noise}
in vec2 vAt; out vec4 color; uniform sampler2D uPicture; uniform float uSince,uShown,uTime;
void main(){ vec4 c=texture(uPicture,vAt); vec2 p=vAt*2.-1.; float r=length(p), round_=atan(p.x,-p.y)/6.2832+.5;
  float own=uSince-(r<.13?0.:r<.73?.14+(r-.13)*.62+.05*fract(round_*12.):.56+round_*.75); float lit=smoothstep(0.,.10,own); float flare=1.+.95*exp(-max(0.,own)*4.2);
  float cloud=.88+.22*noise(vec2(p.x*1.3-uTime*.14,p.y*1.1)); vec3 g=mix(vec3(dot(c.rgb,vec3(.3,.59,.11))),c.rgb,.86);
  c.rgb=g*(mix(.26,1.02*cloud,lit)*mix(1.,flare,lit)); color=vec4(c.rgb,c.a)*lit*uShown; }`;

// The frosted plug a stopper sits on: it closes the glass, and takes its water's colour from below.
export const plugFragment = `${head}${noise}
in vec2 vAt; out vec4 color; uniform vec4 uColor; uniform float uPixel,uDay,uFlash;
void main(){ vec2 p=vec2((vAt.x-.5)*1.5,(.5-vAt.y)*1.5);          // the lip is at 0, a glass is 1 wide
  float side=.405-.035*smoothstep(0.,-.42,p.y); float plug=smoothstep(uPixel,-uPixel,max(abs(p.x)-side,max(-p.y-.36,p.y-.02)));
  float foot=length(vec2(p.x/side,(p.y+.36)/.075)); plug=max(plug,smoothstep(1.+uPixel*6.,1.-uPixel*6.,foot));
  float rimY=.055; float body=smoothstep(uPixel,-uPixel,max(abs(p.x)-.52,max(-p.y,p.y-rimY-.05))); float under=length(vec2(p.x/.52,p.y/.10)), over=length(vec2(p.x/.52,(p.y-rimY-.05)/.10));
  float cap=max(body,smoothstep(1.+uPixel*5.,1.-uPixel*5.,under)); float face=smoothstep(1.+uPixel*5.,1.-uPixel*5.,over);
  float z=sqrt(max(0.,1.-p.x*p.x/.28)); vec3 frost=mix(vec3(.70,.80,.80),vec3(.90,.95,.93),uDay); float grain=.94+.12*noise(p*60.);
  vec3 c=mix(frost*.55,uColor.rgb,.52+.25*smoothstep(0.,-.36,p.y))*(.42+.55*z)*grain; c+=vec3(.9,.82,.68)*exp(-pow((p.x+.26)/.05,2.))*.40;
  vec3 r=mix(frost*.62,uColor.rgb,.38)*(.40+.55*z)*grain+vec3(.95,.86,.70)*exp(-pow((p.x+.30)/.06,2.))*.45;
  vec3 f=mix(frost*.78,uColor.rgb,.30)*(.72+.25*(-p.x))*grain; f+=vec3(1.,.93,.80)*smoothstep(.86,.98,over)*.42; f*=1.-.40*exp(-dot(vec2(p.x*3.4,(p.y-rimY-.05)*12.),vec2(p.x*3.4,(p.y-rimY-.05)*12.)));
  vec3 o=c; float al=plug*.90; o=mix(o,r,cap); al=max(al,cap); o=mix(o,f,face); al=max(al,face); o*=1.+uFlash*.35;
  color=vec4(o*al,al)*uColor.a; }`;

// A picture as it is, over the whole screen.
export const plainFragment = `${head}
in vec2 vAt; out vec4 color; uniform sampler2D uPicture;
void main(){ color=vec4(texture(uPicture,vec2(vAt.x,1.-vAt.y)).rgb,1.); }`;

export const sparkVertex = `${head}
layout(location=0) in vec4 spark; layout(location=1) in vec4 tint; uniform vec2 uView; uniform float uScale; out vec4 vTint;
void main(){ vTint=tint; gl_PointSize=spark.z*uScale; gl_Position=vec4(spark.x/uView.x*2.-1.,1.-spark.y/uView.y*2.,0,1); }`;
export const sparkFragment = `${head}
in vec4 vTint; out vec4 color; void main(){ float r=length(gl_PointCoord*2.-1.); float a=exp(-r*r*5.)*smoothstep(1.,.7,r); float core=smoothstep(.34,.12,r); color=vec4((vTint.rgb*a+vec3(1.)*core*.35)*vTint.a,core*vTint.a*.3); }`;

// A drop over a glass: what its water and the water held would turn into. The
// two run into it from either side.
export const dropFragment = `${head}${noise}
in vec2 vAt; out vec4 color; uniform vec3 uBase,uFrom,uInto; uniform float uTime,uShown,uPixel;
void main(){ vec2 p=(vAt-.5)*2.; p.y=-p.y; float r=.40; vec2 q=p; q.y+=.12;
  float neck=clamp((q.y+.02)/.72,0.,1.); float wide=r*(q.y<0.?sqrt(max(0.,1.-q.y*q.y/(r*r))):pow(1.-neck,1.25)*1.0*sqrt(max(0.,1.-0.*neck)));
  float a=smoothstep(uPixel,-uPixel,abs(q.x)-wide)*step(-r,q.y)*step(q.y,.70);
  float turn=q.x/r+.35*sin(q.y*8.+uTime*2.4); vec3 two=mix(uInto,uFrom,smoothstep(-.35,.35,turn)); float edge=smoothstep(.35,.95,length(q)/r);
  vec3 c=mix(uBase,two,edge*.55*smoothstep(-.2,-.45,q.y)); float z=sqrt(max(0.,1.-min(1.,dot(q,q)/(r*r)))); c=c*(.62+.55*z)+vec3(.8)*exp(-dot(q-vec2(-.13,.10),q-vec2(-.13,.10))*160.)+uBase*.18;
  float halo=exp(-dot(q,q)*5.5)*.42*(1.-smoothstep(.75,1.,max(abs(p.x),abs(p.y))));
  color=vec4(c*a+uBase*halo*(1.-a),a)*uShown; }`;
