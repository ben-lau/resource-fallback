import type { Frame } from './recovery';
export function siteNames(en: boolean) {
  return en ? ['Primary', 'Backup', 'Origin'] : ['主 CDN', '备用 CDN', '源站'];
}
export function describe(f: Frame, en: boolean, plain = false) {
  const { kind, attempt: a, site: i } = f;
  const t = (zh: string, english: string) => (en ? english : zh);
  const name = siteNames(en)[i];
  const short = t(['主站', '备用站', '源站'][i], name);
  const copy = {
    script: [
      'lazy-b.js',
      'check',
      t('脚本就绪', 'Script ready'),
      t('JS 已就绪', 'Script ready'),
      t(
        '翻页脚本已到，Webpack 还在等下一页的样式。',
        'Webpack still needs the next spread’s stylesheet.',
      ),
      t(
        '页面把下一页做成一次懒加载。脚本和抽出的 CSS 都就绪后，路由才会挂载。',
        'The next spread is a lazy route. The loader waits for both its script and the extracted CSS before mounting it.',
      ),
    ],
    miss: [
      'lazy-b.css',
      'close',
      t('样式失败', 'CSS failed'),
      t('样式请求失败', 'Stylesheet failed'),
      t(
        '下一页的脚本已到，样式没到。翻页卡在这里。',
        'The script arrived without its styles. The page is stuck.',
      ),
      plain
        ? t('浏览器直接将错误交给加载器。', 'The browser sends the error straight to the loader.')
        : t(
            '观察器在捕获阶段拦下样式错误，暂缓通知原 link 上的监听器。这次失败计入尝试总数。',
            'The observer intercepts the error in the capture phase. The original link’s listener is still waiting. This failure counts as the first attempt.',
          ),
    ],
    retry: [
      'rf:retry',
      'loop',
      t('同址重试 ' + a, 'Retry ' + a),
      t(short + '第 ' + a + ' 次重试', name + ' retry ' + a),
      t(name + ' 仍不可用。', 'This host is still unavailable.'),
      t(
        'rf:retry 表示已决定重试。此帧合并展示决定和该次请求失败的结果。每个地址单独计数，样式表不会追加动态导入用的 __rf 参数。',
        'rf:retry signals a decision to retry. This frame also shows that attempt failing. Each address gets a new retry budget. Stylesheets do not use the __rf query parameter for dynamic imports.',
      ),
    ],
    fallback: [
      'rf:fallback',
      'right',
      t(i === 1 ? '切到备用站' : '回到源站', i === 1 ? 'Try backup' : 'Try origin'),
      t('切换到' + short, 'Try ' + name.toLowerCase()),
      t(
        '只换地址前缀，保留 assets/lazy-b.css。',
        'The prefix changes. The path stays assets/lazy-b.css.',
      ),
      t(
        '协调器选出了下一地址，结果还未知。每个站点都应部署相同版本的资源，包含一致的目录和文件名。',
        'The coordinator has selected a candidate. It has not loaded yet. All hosts should serve the same release with the same paths and filenames.',
      ),
    ],
    ready: [
      'rf:success',
      'check',
      t('样式就绪', 'CSS ready'),
      t('替换节点加载完成', 'New link loaded'),
      t(
        '第 ' + a + ' 次尝试成功。原来的 link 还在等回执。',
        'Attempt ' + a + ' worked. The original link is still waiting.',
      ),
      t(
        '替换节点加载完成，协调器发出 rf:success。Webpack 仍然监听原来的节点。为了看清这两个动作，分镜把它们拆开了。',
        'The replacement link loaded. The coordinator emits rf:success, but Webpack is listening on the original link. The player separates these adjacent events so you can see both.',
      ),
    ],
    success: [
      'link · load',
      'check',
      t('页面显示', 'Page shown'),
      t('下一页已打开', 'Page turned'),
      i
        ? t(
            '原 link 收到 load，刚才的翻页接着完成。',
            'The original link received load. The same turn resumes.',
          )
        : t('主站首次加载成功，无需恢复。', 'The first request succeeded.'),
      i
        ? t(
            '观察器在原 link 上补发 load。Webpack 的样式加载器结束等待，模块可以挂载。读者没有发起第二次翻页。',
            'The observer dispatches load on the original link. Webpack resolves its pending promise and mounts the module without another user action.',
          )
        : t(
            '首次请求成功时没有发生恢复，因此不会发出 rf:success。',
            'First-attempt success needs no recovery and emits no rf:success event.',
          ),
    ],
    end: [
      'rf:error',
      'close',
      t('候选耗尽', 'Exhausted'),
      t('没有可用地址', 'No host left'),
      t('所有允许的地址都已试过。', 'Every configured address has failed.'),
      t(
        '协调器结束会话并发出 rf:error。应用自行决定如何向用户展示错误。',
        'The coordinator closes the session and emits rf:error. The application decides what to show the reader.',
      ),
    ],
    failed: [
      'link · error',
      'close',
      t('加载终止', 'Stopped'),
      t('原节点收到 error', 'Link error'),
      t('读者停在原页，应用可以提供重试入口。', 'The reader stays on this spread. Offer a retry.'),
      plain
        ? t(
            '没有恢复处理。样式第一次失败，加载器直接收到 error。',
            'Without recovery the first stylesheet error reaches the loader immediately.',
          )
        : t(
            '观察器向原 link 补发一次带标记的 error，避免重新触发恢复。加载器可以把失败交回业务。',
            'The observer marks and re-dispatches one error on the original link so it cannot re-enter recovery. The loader can now reject the import.',
          ),
    ],
  } as const;
  const [code, icon, title, headline, note, detail] = copy[kind];
  return { code, icon, title, headline, note, detail };
}
