import {beforeAll,it,expect} from 'vitest';
import Module,{type ManifoldToplevel} from 'manifold-3d';
import {readFileSync} from 'node:fs';
import {nfcPoints} from '../shared/nfc';
import {defaults,validateDesign} from '../keychain/src/model';
import {buildDesign} from '../keychain/src/geometry';
import {petDesignDefaults,validatePetDesign} from '../petid/src/model';
import {buildPetTag,petNfcPreview} from '../petid/src/geometry';
let api:ManifoldToplevel;
const f=readFileSync('node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff');
const font=f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength) as ArrayBuffer;
beforeAll(async()=>{api=await Module();api.setup();});
it('shares rounded rectangle bounds between geometry and guide',()=>{
 const points=nfcPoints({x:3,y:-2,radius:0,shape:'rect',width:20,height:10,corner:5},1.2);
 expect(Math.max(...points.map(p=>p[0]))).toBeCloseTo(14.2);
 expect(Math.min(...points.map(p=>p[1]))).toBeCloseTo(-8.2);
});
it('cuts rectangular and rounded NFC pockets in Keychain',()=>{
 const d={...defaults,base:'square' as const,nfcEnabled:true,nfcShape:'rect' as const,nfcWidth:20,nfcHeight:10};
 const sharp=buildDesign(api,d,font),rounded=buildDesign(api,{...d,nfcCorner:4},font);
 expect(rounded.volume).toBeGreaterThan(sharp.volume);expect(rounded.components).toBe(1);
 expect(()=>buildDesign(api,{...d,nfcCorner:6},font)).toThrow('Raio NFC');
 const old={...defaults} as any;delete old.nfcShape;expect(validateDesign(old).nfcShape).toBe('round');
});
it('reports the actual rotated Pet ID cavity and keeps a diagnostic envelope on failure',()=>{
 const d=structuredClone(petDesignDefaults);d.pet.tagShape='rect';d.pet.tagCorner=3;
 const r=buildPetTag(api,d,font);
 expect(r.nfcGuide).toMatchObject({shape:'rect',corner:3.25,valid:true,x:r.pet.cavity.x,y:r.pet.cavity.y,bottom:r.pet.cavity.bottom,top:r.pet.cavity.top});
 expect(r.nfcGuide!.width).toBe(r.pet.cavity.rotated?10.5:20.5);
 const invalid={...d,pet:{...d.pet,tagW:40,tagH:30}};
 expect(()=>buildPetTag(api,invalid,font)).toThrow();
 const preview=petNfcPreview(api,invalid);
 expect(preview.nfcGuide).toMatchObject({shape:'rect',valid:false});expect(preview.parts[0].name).toBe('Envelope de referência');
 const old=structuredClone(d) as any;delete old.pet.tagCorner;expect(validatePetDesign(old).pet.tagCorner).toBe(0);
});
