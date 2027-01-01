import { assertEquals } from "jsr:@std/assert@1";
import { canonicalJson, sha256Hex, validateStatement } from "../index.ts";

Deno.test("canonical JSON sorts object keys deterministically",()=>{
 assertEquals(canonicalJson({z:1,a:{y:2,x:3}}),'{"a":{"x":3,"y":2},"z":1}');
});
Deno.test("DDS structural validation rejects missing required declarations",()=>{
 const r=validateStatement({});
 assertEquals(r.valid,false);
 assertEquals(r.errors.includes("missing_operator_name"),true);
 assertEquals(r.errors.includes("geolocation_required"),true);
});
Deno.test("DDS structural validation accepts a complete well-formed declaration",()=>{
 const r=validateStatement({operator_name:"Exporter Ltd",operator_address:"Lagos, Nigeria",commodity:"cocoa",product_description:"Cocoa beans",quantity_kg:1000,country_of_production:"NG",production_period_start:"2026-01-01",production_period_end:"2026-12-31",geolocation:[{type:"Polygon",coordinates:[[[3,6],[3.1,6],[3.1,6.1],[3,6.1],[3,6]]]}],risk_conclusion:"negligible"});
 assertEquals(r.valid,true);
 assertEquals(r.errors,[]);
});
Deno.test("DDS quantity and country validation are strict",()=>{
 const r=validateStatement({operator_name:"x",operator_address:"x",commodity:"cocoa",product_description:"x",quantity_kg:-1,country_of_production:"NGA",production_period_start:"2026-12-31",production_period_end:"2026-01-01",geolocation:[{coordinates:[[1,2]]}],risk_conclusion:"negligible"});
 assertEquals(r.errors.includes("invalid_quantity_kg"),true);
 assertEquals(r.errors.includes("invalid_country_of_production"),true);
 assertEquals(r.errors.includes("invalid_production_period"),true);
});
Deno.test("DDS snapshot digest is SHA-256 hex",async()=>{
 const h=await sha256Hex({a:1});
 assertEquals(h.length,64);
 assertEquals(/^[0-9a-f]{64}$/.test(h),true);
});
