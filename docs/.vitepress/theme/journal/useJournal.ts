import { computed, inject } from 'vue';
import { useData, withBase } from 'vitepress';
import { sessionKey, type TideSession } from '../tide/session';

export function useJournal() {
  const { lang } = useData();
  const en = computed(() => lang.value.startsWith('en'));
  const t = (zh: string, english: string) => (en.value ? english : zh);
  const link = (path: string) => withBase((en.value ? '/en' : '') + path);
  const session = inject<TideSession>(sessionKey)!;
  return { t, link, session };
}
