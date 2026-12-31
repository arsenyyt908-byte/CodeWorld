// Materials for the pedestrian camera. All light, cladding and pavement
// detail is procedural. No texture requests or city-wide shadow passes.
const common = `
uniform float day;
uniform float wet;
uniform float haze;
uniform float reach;
uniform float clockTime;
float hash(vec2 p) {
  vec3 f=fract(p.xyx * vec3(.1031,.1030,.0973));
  f+=dot(f,f.yzx+33.33);
  return fract((f.x+f.y)*f.z);
}
float band(float x, float middle, float radius, float aa){
  return 1.-smoothstep(radius-aa,radius+aa,abs(x-middle));
}
vec3 horizon(){
  return mix(mix(vec3(.26,.20,.40),vec3(.42,.68,.88),day),
             vec3(.40,.48,.61),haze);
}
vec3 air(vec3 c, vec3 pos){
  float d=length(cameraPosition-pos);
  float factor=1.-exp(-d*(.018+.15*haze));
  factor=max(factor,smoothstep(reach*.56,reach,d));
  return mix(c,horizon(),factor);
}
`;

export const skylineVertex = `
varying vec3 ray;
void main(){
  ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
  gl_Position=vec4(position.xy,1.,1.);
}
`;
export const skylineFragment =
  common +
  `
varying vec3 ray;
uniform vec3 sun;
void main(){
  vec3 dir=normalize(ray);
  float h=max(0.,dir.y);
  float dist=length(dir-sun);
  vec3 high=mix(vec3(.008,.012,.053),vec3(.08,.29,.59),day);
  vec3 sky=mix(horizon(),high,1.-exp(-4.6*h));
  sky+=vec3(.18,.046,.065)*exp(-pow(abs(10.*(h-.085)),2.))*(1.-day);
  vec2 stars=dir.xz/(dir.y+.15)*87.;
  float point=hash(floor(stars));
  float star=(1.-smoothstep(.02,.14,length(fract(stars)-.5)))*step(.953,point);
  sky+=vec3(.66,.86,1.)*star*smoothstep(.05,.43,h)*(1.-day);
  sky+=mix(vec3(1.,.43,.19),vec3(1.,.88,.61),day)*
      (.48*exp(-dist*7.)+ .3*exp(-dist*18.)+1.25*(1.-smoothstep(.041,.044,dist)));
  // Low silhouettes soften the horizon without inventing extra towers.
  vec2 axis=normalize(dir.xz+vec2(.0001));
  float ridge=.077+.024*sin(axis.x*13.+axis.y*8.)+.012*sin(axis.x*22.-axis.y*26.)+.007*cos(axis.x*63.+axis.y*11.);
  float hill=.039+.015*cos(axis.y*17.+axis.x*9.)+.009*sin(axis.x*33.-axis.y*37.);
  sky=mix(sky,mix(vec3(.144,.148,.283),vec3(.42,.57,.78),day),1.-smoothstep(ridge-.001,ridge+.001,h));
  sky=mix(sky,mix(vec3(.082,.099,.193),vec3(.30,.50,.67),day),1.-smoothstep(hill-.001,hill+.001,h));
  sky=mix(horizon(),sky,smoothstep(0.,.034,h));
  sky=mix(sky,horizon(),min(1.,haze*.75+wet*.19));
  gl_FragColor=vec4(sky,1.);
  #include <colorspace_fragment>
}
`;

export const buildingVertex = `
attribute float towerHeight;
attribute vec3 hue;
varying vec3 vColor;
varying vec3 vPoint;
varying vec3 vFace;
varying vec2 vUv;
varying float vHeight;
varying float vId;
varying vec2 towerCenter;
void main(){
  vec4 world=instanceMatrix * vec4(position,1.);
  vColor=hue;
  vPoint=world.xyz;
  vFace=normal;
  vUv=uv;
  vHeight=towerHeight;
  vId=float(gl_InstanceID);
  towerCenter=instanceMatrix[3].xz;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;

export const buildingFragment =
  common +
  `
uniform float selected;
uniform float aimed;
uniform sampler2D fileSign;
varying vec3 vColor;
varying vec3 vPoint;
varying vec3 vFace;
varying vec2 vUv;
varying float vHeight;
varying float vId;
varying vec2 towerCenter;
void main(){
  float id=floor(vId+.5);
  float on=1.-step(.25,abs(id-selected));
  float hover=1.-step(.25,abs(id-aimed));
  vec3 hue=mix(vColor,vec3(.27,.95,.82),on*.19);
  float y=vPoint.y;
  float x=vUv.x;
  float rim=min(x,1.-x);
  float edge=min(y,vHeight-y);
  float facing=.72+.18*vFace.z+.10*vFace.x;
  float side=step(.5,abs(vFace.x));
  float style=hash(vec2(id,2.));
  float aa=max(.0005,fwidth(x)*.66);
  float ay=max(.0005,fwidth(y)*.66);
  float rows=3.5+floor(style*3.);
  float cols=5.+floor(hash(vec2(id,1.))*5.);
  vec2 tile=vec2(x*cols, (y-.36)*rows);
  vec2 unit=fract(tile);
  vec2 fw=min(vec2(.49),max(vec2(.001),fwidth(tile)*.6));
  vec2 panes=smoothstep(vec2(.075,.11)-fw,vec2(.075,.11)+fw,unit)
            *(1.-smoothstep(vec2(.925,.82)-fw,vec2(.925,.82)+fw,unit));
  float windows=panes.x*panes.y;
  float seed=hash(floor(tile)+vec2(id*4.7,side*32.6));
  float lit=step(.62,seed)*(.48+.52*fract(seed*14.2));
  float daylight=day*.44;
  vec3 glass=vec3(.009,.025,.062)+hue*(.063+.021*unit.y);
  vec3 view=normalize(cameraPosition-vPoint);
  float fres=pow(1.-clamp(dot(vFace,view),0.,1.),3.);
  glass+=fres*vec3(.12,.17,.21)+daylight*vec3(.28,.41,.53);
  glass+=mix(vec3(.06,.015,.045),vec3(.013,.026,.08),style)*(1.-vUv.y);
  glass+=vec3(.15,.065,.095)*exp(-abs(view.y+.14)*10.);
  vec3 windowLight=mix(hue,vec3(1.,.66,.27),step(.919,seed));
  glass+=windowLight*lit*(.75-.44*day);
  vec3 wall=vec3(.012,.022,.05)+vec3(.13,.15,.20)*day+hue*.025;
  vec3 color=mix(wall,glass,windows);
  color=mix(color,wall+hue*.16,smoothstep(.19,.48,max(fw.x,fw.y)));
  color+=hue*band(unit.y,.957,.016,fw.y)*.13;
  if(style>.64){
    color=mix(color,wall*1.65,band(abs(x-.5),.28,.022,aa));
    color+=hue*.38*band(abs(x-.5),.306,.004,aa);
  }
  if(style<.32){
    float belt=fract((y-.36)*rows*.25);
    color=mix(color,wall,band(belt,.01,.045,.01));
    color+=hue*band(belt,.04,.012,.006)*.38;
  }
  float roof=1.-smoothstep(.052-ay,.052+ay,vHeight-y);
  color=mix(color,wall*1.7,roof);
  color*=facing;
  color+=vec3(.018,.015,.048)*(.5+.5*sin(vId*2.1));
  // Recessed glass storefronts, door frames, warm lobby light and a lintel.
  if(y<.348){
    float post=band(fract(x*5.),.5,.044,aa*4.);
    float door=band(x,.5,.135,aa);
    float pane=band(y,.155,.116,ay);
    vec3 inside=mix(hue,vec3(.99,.58,.23),.4+.32*style);
    vec3 lobby=inside*(.13+.36*y)+.02;
    lobby+=inside*.46*band(y,.230,.012,ay);
    lobby+=vec3(.015,.022,.04)*post;
    lobby=mix(lobby,wall,post*.78);
    lobby=mix(lobby,inside*.36,door);
    lobby=mix(lobby,wall*.44,band(x,.5,.005,aa)+band(abs(x-.5),.134,.008,aa));
    lobby+=vec3(1.,.74,.38)*band(abs(x-.5),.018,.002,aa)*band(y,.14,.025,ay);
    color=mix(wall*1.4,lobby,pane);
    color+=hue*(band(y,.295,.008,ay)+.36*band(y,.021,.004,ay));
    color*=.60+.4*smoothstep(.005,.14,y);
  }
  float beam=band(rim,.024,.006,aa);
  color*=.66+.34*smoothstep(.0,.056,rim);
  color+=hue*(beam*(.58+on*.72)+.21*exp(-rim*30.));
  color+=hue*(band(edge,.032,.009,ay)*.93+ .15*exp(-edge*24.));
  if(vFace.y>.5){
    float b=min(rim,min(vUv.y,1.-vUv.y));
    color=wall*1.7+hue*(.085+band(b,.044,.018,aa));
  }else if(on>.5){
    vec2 offset=abs(cameraPosition.xz-towerCenter);
    bool front=side==step(offset.y,offset.x);
    float center=min(.55,vHeight-.13);
    vec2 st=vec2((x-.5)/.84+.5,(y-center)/.177+.5);
    if(front && st.x>=0. && st.x<=1. && st.y>=0. && st.y<=1.) {
      color=texture2D(fileSign,st).rgb;
    } else {
      color+=vec3(.18,1.,.7)*.13*exp(-abs(y-center)*13.);
    }
  }
  color+=hue*(on*.036+hover*.025);
  gl_FragColor=vec4(air(color,vPoint),1.);
  #include <colorspace_fragment>
}
`;

export const plazaVertex = `
attribute vec2 extent;
varying vec2 local;
varying vec2 size;
varying vec3 world;
void main(){
  vec4 p=instanceMatrix * vec4(position,1.);
  local=uv*extent;
  size=extent;
  world=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`;
export const plazaFragment =
  common +
  `
varying vec2 local;
varying vec2 size;
varying vec3 world;
void main(){
  vec2 border=min(local,size-local);
  float d=min(border.x,border.y);
  float u=border.x<border.y?local.y:local.x;
  float aa=clamp(fwidth(d),.0008,.02);
  float noise=hash(floor(world.xz*123.));
  vec3 asphalt=vec3(.017,.027,.049)+noise*.007+day*vec3(.14,.15,.17);
  vec3 stone=vec3(.045,.066,.108)+day*vec3(.2,.22,.24);
  vec2 tile=world.xz*3.5;
  vec2 grid=abs(fract(tile)-.5);
  float joint=smoothstep(.47,.495,max(grid.x,grid.y));
  stone*=1.-.34*joint-.07*hash(floor(tile));
  vec3 c=mix(asphalt,stone,smoothstep(.39-aa,.39+aa,d));
  float cross=band(max(border.x,border.y),.70,.16,aa);
  float dash=band(fract(u*1.53),.5,.29,.01);
  c+=vec3(.89,.61,.24)*band(d,.024,.011,aa)*dash*(1.-cross);
  c+=vec3(.57,.72,.85)*band(d,.341,.009,aa);
  c+=vec3(.60,.68,.72)*cross*band(d,.207,.124,aa)*band(fract(d*16.),.5,.31,aa*6.);
  c+=vec3(.36,.96,.94)*band(d,.405,.009,aa)*(.55+.42*dash);
  c+=vec3(.026,.096,.108)*exp(-abs(d-.405)*12.);
  float wear=hash(floor(world.xz*22.));
  float gloss=wet+.18;
  c+=gloss*vec3(.025,.053,.086)*(1.+.5*wear);
  c+=gloss*vec3(.18,.13,.07)*pow(1.-abs(normalize(cameraPosition-world).y),4.);
  gl_FragColor=vec4(air(c,world),1.);
  #include <colorspace_fragment>
}
`;

export const groundVertex = `
varying vec3 ground;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  ground=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`;
export const groundFragment =
  common +
  `
varying vec3 ground;
void main(){
  vec2 grid=ground.xz*.65;
  vec2 w=max(fwidth(grid),vec2(.0001));
  vec2 edges=abs(fract(grid-.5)-.5)/w;
  float glow=(1.-smoothstep(.15,1.,min(edges.x,edges.y)))*(1.-smoothstep(.1,.5,max(w.x,w.y)));
  vec3 c=mix(vec3(.009,.023,.067),vec3(.16,.27,.39),day);
  c+=glow*vec3(.037,.09,.16);
  gl_FragColor=vec4(air(c,ground),1.);
  #include <colorspace_fragment>
}
`;
