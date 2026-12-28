import test from "node:test";
import assert from "node:assert/strict";
import { getDateChoices, hasOpenSlot, isPastSlot, localDate, sessionLabel } from "../src/pages/patient/bookingTime.js";

const date = "2026-12-28";
const now = new Date("2026-12-28T10:15:00Z");
test("Vietnam time and slot cutoff", () => {
  assert.equal(isPastSlot(date, "17:15", now), true);
  assert.equal(isPastSlot(date, "17:30", now), false);
  assert.equal(isPastSlot("2026-12-29", "07:30", now), false);
  assert.equal(isPastSlot("2026-12-27", "23:30", now), true);
});
test("seven days follow the Vietnam date across New Year", () => {
  const days = getDateChoices(localDate(new Date("2026-12-31T17:01:00Z")));
  assert.equal(days.length, 7);
  assert.equal(days[0], "2027-01-01");
  assert.equal(days[6], "2027-01-07");
});
test("morning, afternoon and evening sessions", () => {
  assert.deepEqual(["07:30","13:30","17:30"].map(sessionLabel), ["Buổi sáng","Buổi chiều","Buổi tối"]);
});
test("only future slots with capacity can be suggested", () => {
  const open = (...available_slots) => hasOpenSlot([{ available_slots }], date, now);
  assert.equal(open(), false);
  assert.equal(open("16:45", {time:"17:15"}, {time:"18:00",remaining:0}, {time:"19:00",disabled:true}), false);
  assert.equal(open({time:"17:30", remaining:3}), true);
  assert.equal(open("23:30"), true);
  assert.equal(hasOpenSlot([{available_slots:["23:30"]}], date, new Date("2026-12-28T16:30:00Z")), false);
});
