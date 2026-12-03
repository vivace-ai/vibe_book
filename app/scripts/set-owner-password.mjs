// 사장님 로그인 비밀번호를 새로 정한다 (F-13). 앱을 만든 사람이 자기 컴퓨터의 터미널에서 직접 실행한다.
//
// 실행: node --env-file=.env.local scripts/set-owner-password.mjs
//
// - 이메일로 계정을 찾아 맞는지 물은 뒤, 새 비밀번호를 두 번 받아 같을 때만 바꾼다.
//   계정과 가게의 연결은 그대로 남는다. 사장님 표에 연결된 계정인지는 확인하지 않는다.
// - 비밀번호는 명령어에 적지 않고 실행한 뒤에 입력한다. 그래서 명령어 기록에 남지 않는다.
//   입력한 글자는 화면에 보이지 않고, 파일이나 로그에도 남기지 않는다.
// - 비밀 키는 모든 계정을 바꿀 수 있다. 이 파일을 앱(app/, components/, lib/)에서 불러오지 않는다.

import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { createClient } from "@supabase/supabase-js";

/** Supabase가 받는 가장 짧은 길이. 관리자 기능에서 길이를 검사하지 않더라도 더 짧게 정하지 못하게 한다. */
const MIN_LENGTH = 6;
const PAGE_SIZE = 100;

function stop(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !secretKey) {
  stop("접속 정보가 없어요. 앱 폴더에서 node --env-file=.env.local scripts/set-owner-password.mjs 로 실행해 주세요.");
}
// 다른 명령의 결과를 넘겨받으면 비밀번호가 명령어 기록에 남을 수 있어서, 직접 입력할 때만 실행한다.
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  stop("터미널에서 직접 실행해 주세요. 바꾼 것은 없어요.");
}

const supabase = createClient(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let hidden = false;
let finished = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!hidden) process.stdout.write(chunk, encoding);
    callback();
  },
});
const terminal = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
// Ctrl+C나 Ctrl+D를 누르면 아무것도 바꾸지 않고 끝낸다.
terminal.on("close", () => {
  if (!finished) stop("그만뒀어요. 바꾼 것은 없어요.");
});

/** 입력한 글자를 화면에 보여 주지 않고 받는다. */
async function askHidden(label) {
  process.stdout.write(label);
  hidden = true;
  const value = await terminal.question("");
  hidden = false;
  process.stdout.write("\n");
  return value;
}

async function findUser(email) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) stop(`계정을 찾지 못했어요 (오류: ${error.code ?? error.status ?? "연결 문제"}). 바꾼 것은 없어요.`);
    const found = data.users.find((user) => user.email?.toLowerCase() === email);
    if (found || data.users.length < PAGE_SIZE) return found;
  }
}

const email = (await terminal.question("사장님 이메일: ")).trim().toLowerCase();
if (!email) stop("이메일을 넣어 주세요. 바꾼 것은 없어요.");

const user = await findUser(email);
if (!user) stop("이 이메일로 만든 계정이 없어요. 바꾼 것은 없어요.");

console.log(`찾은 계정: ${user.email} (UID 시작: ${user.id.slice(0, 4)})`);
const answer = (await terminal.question("이 계정의 비밀번호를 바꿀까요? (네/아니요): ")).trim().toLowerCase();
if (!["네", "y", "yes"].includes(answer)) stop("그만뒀어요. 바꾼 것은 없어요.");

console.log("이제 입력하는 글자는 화면에 보이지 않아요. 다 넣고 Enter를 눌러 주세요.");
const password = await askHidden("새 비밀번호: ");
if (password.length < MIN_LENGTH) stop(`비밀번호는 ${MIN_LENGTH}자 이상이어야 해요. 바꾼 것은 없어요.`);
const again = await askHidden("새 비밀번호 한 번 더: ");
if (password !== again) stop("두 비밀번호가 달라요. 바꾼 것은 없어요.");

finished = true;
terminal.close();

const { error } = await supabase.auth.admin.updateUserById(user.id, { password });
if (error?.code === "weak_password") {
  stop("Supabase가 너무 약한 비밀번호라서 받지 않았어요. 바꾼 것은 없어요.");
}
if (error) {
  stop(
    `비밀번호가 바뀌었는지 확인하지 못했어요 (오류: ${error.code ?? error.status ?? "연결 문제"}). 새 비밀번호로 로그인해 보세요.`,
  );
}
console.log("\n비밀번호를 바꿨어요. 로그인 화면에서 새 비밀번호로 로그인해 보세요.");
