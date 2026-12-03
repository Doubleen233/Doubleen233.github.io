#!/usr/bin/env node
/**
 * 手动触发一次「构建并部署」流水线
 *
 *   npm run trigger           # 触发 source 分支
 *   npm run trigger -- main   # 指定分支
 *
 * GitHub 内置的 schedule 是 best-effort，本仓库实测延迟已达 20 小时，
 * 所以日常更新交给外部定时器（cron-job.org）调这个 workflow_dispatch 接口，
 * 需要临时补数据时用本脚本。
 *
 * 凭据来自本机 git credential（即你 push 时用的那个），不落盘、不写进仓库。
 */

import { execFileSync } from 'node:child_process';

const OWNER = 'Doubleen233';
const REPO = 'Doubleen233.github.io';
const WORKFLOW = 'deploy.yml';
const REF = process.argv[2] || 'source';

function readGitToken() {
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const line = out.split('\n').find((l) => l.startsWith('password='));
    return line ? line.slice('password='.length).trim() : '';
  } catch (err) {
    return '';
  }
}

async function main() {
  const token = readGitToken();
  if (!token) {
    console.error('没有读到 GitHub 凭据。先在本仓库执行一次 git push，或改用 PAT 触发。');
    process.exit(1);
  }

  const url = `https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/dispatches`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'blog-trigger',
    },
    body: JSON.stringify({ ref: REF }),
  });

  if (res.status !== 204) {
    console.error('触发失败 HTTP', res.status, (await res.text()).slice(0, 200));
    process.exit(1);
  }

  console.log('已触发构建（分支 %s），流水线通常 1~2 分钟完成。', REF);
  console.log('进度：https://github.com/%s/%s/actions', OWNER, REPO);
}

main().catch((err) => {
  console.error('触发异常：', err.message);
  process.exit(1);
});
