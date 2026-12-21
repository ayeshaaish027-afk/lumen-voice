// Used automatically when no server is running (preview mode, no password).
const DEMO=[["L-1001","Ahmed Raza","+15550100101","Interested",1,"Answered","Callback Tuesday 2 PM"],["L-1002","Sara Khan","+15550100102","Follow-up Required",2,"Answered","Send information"],["L-1003","John Miller","+15550100103","Attempted",1,"No answer","Retry in next window"],["L-1004","Maria Lopez","+15550100104","Not Interested",1,"Answered","No further action"],["L-1005","David Chen","+15550100105","Dead / Unreachable",3,"No answer","Archived"],["L-1006","Emma Brown","+15550100106","Ready to Call",0,"","Call when window opens"]].map(([id,name,phone,status,attempts,outcome,next])=>({id,name,phone,status,attempts,outcome,next}));
function windowOpen(){const d=new Date(),h=d.getHours();return d.getDay()!==0&&h>=10&&h<19}
async function demoApi(p,o){
  const body=(o&&o.body)||{};
  if(p==="/api/me"||p==="/api/login"||p==="/api/logout")return{ok:true};
  if(p==="/api/status")return{windowOpen:windowOpen(),tz:"your computer (preview mode, no server)",airtable:false,n8n:false};
  if(p==="/api/leads")return{mode:"demo",leads:DEMO};
  if(p.startsWith("/api/slots")){const d=new Date(decodeURIComponent(p.split("date=")[1])+"T12:00:00");
    return{mode:"demo",slots:d.getDay()===0?[]:Array.from({length:9},(_,i)=>({time:String(10+i).padStart(2,"0")+":00",free:![11,15].includes(10+i)}))}}
  if(p==="/api/appointment"){if(!body.lead_id)throw new Error("Enter a lead ID");
    return{mode:"demo",appointment:body.date&&body.time?{lead_id:body.lead_id,status:"Scheduled",date:body.date,time:body.time,with:"Sales representative"}:{lead_id:body.lead_id,status:"No appointment found"}}}
  if(p==="/api/call"){if(!body.lead_id||!/^\+?[0-9]{8,15}$/.test(body.phone||""))throw new Error("Enter a lead ID and a phone number like +15550100102");
    if(!windowOpen())throw new Error("Outside the calling window (Monday to Saturday, 10 AM to 7 PM).");
    return{mode:"demo",call:{call_id:"demo-"+Date.now(),status:"queued"}}}
  throw new Error("Not available in preview");
}
