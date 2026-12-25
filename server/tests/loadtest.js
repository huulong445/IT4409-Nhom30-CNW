import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "30s", target: 100 }, // 30s làm nóng lên 100 VU
    { duration: "60s", target: 100 }, // 60s giữ tải 100 VU
  ],
};

export default function () {
  const res = http.get(
    "https://it4409-nhom30-cnw-production.up.railway.app/api/v1/test",
  );
  check(res, {
    "status is 200": (r) => r.status === 200,
  });
  sleep(1);
}
