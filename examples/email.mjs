import {decision,action,run} from "../dist/index.js";
// Mock model: replace evaluate with an async SDK call.
const flow={start:"reply",nodes:{
  reply:decision({evaluate:async email=>({score:email.body.includes("?")?0.95:0.1}),cases:[{when:r=>r.score>=0.8,next:"replyAction"},{when:r=>r.score<=0.2,next:"task"}],default:"review"}),
  task:decision({evaluate:async email=>({score:email.body.includes("deadline")?0.95:0.1}),cases:[{when:r=>r.score>=0.8,next:"todo"},{when:r=>r.score<=0.2,next:"archive"}],default:"review"}),
  replyAction:action(()=> "reply"),todo:action(()=> "todo"),archive:action(()=> "archive"),review:action(()=> "review")
}};
console.log(JSON.stringify(await run(flow,{from:"sender@example.com",to:["recipient@example.com"],bcc:[],body:"deadline tomorrow"},{maxSteps:10}),null,2));
