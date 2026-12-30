import {build} from './src/urban.ts'
import {geo,local} from './src/coords.ts'
import c from '../backend/city.json' with {type:'json'}
import assert from 'node:assert/strict'
for(const [x,y] of [[-500,500],[500,-500],[0,0],[175,-18]]){
 const [a,b]=local(c,...geo(c,x,y));assert(Math.hypot(a-x,b-y)<1e-6)
}
for(const detail of [0,1,2]){
 const {layers,ids}=build(c,()=>0,{detail,trees:.65},{walls:[]})
 const objects=new Set(Object.values(ids).flat())
 assert.equal(objects.size,c.objects.length)
 for(const group of Object.values(layers))group.traverse(o=>{if(o.geometry){assert(o.geometry.attributes.position.array.every(Number.isFinite));if(o.instanceMatrix)assert(o.instanceMatrix.array.every(Number.isFinite))}})
 console.log({detail,objects:objects.size,roadTriangles:ids['road:strip'].length,trees:layers.vegetation.children[0].count})
}
