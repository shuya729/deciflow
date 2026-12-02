import test from "node:test";
import assert from "node:assert/strict";
import {decision,action,run} from "../dist/index.js";
const flow={start:"d",nodes:{d:decision({evaluate:async x=>x,cases:[{when:x=>x>=0.8,next:"a"}],default:"b"}),a:action(()=> "yes"),b:action(()=> "review")}};
test("threshold and trace",async()=>{const r=await run(flow,0.8,{maxSteps:2});assert.equal(r.output,"yes");assert.deepEqual(r.trace.map(x=>x.node),["d","a"]);});
test("default",async()=>assert.equal((await run(flow,0.3,{maxSteps:2})).output,"review"));
test("cycle limit",async()=>{const r=await run({start:"d",nodes:{d:decision({evaluate:()=>0,cases:[],default:"d"})}},null,{maxSteps:3});assert.equal(r.status,"maxSteps");assert.equal(r.trace.length,3);});
test("action failure",async()=>{const r=await run({start:"a",nodes:{a:action(()=>{throw Error("oops")})}},null,{maxSteps:1});assert.equal(r.status,"failed");});
test("invalid target",async()=>assert.rejects(run({start:"d",nodes:{d:decision({evaluate:()=>0,cases:[],default:"missing"})}},null,{maxSteps:1})));
