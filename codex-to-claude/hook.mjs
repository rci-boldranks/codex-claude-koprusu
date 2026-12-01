import { pathToFileURL } from 'node:url';
import { Store, MAX_ROUNDS, deliveryDigest } from './store.mjs';
import { filesMatch } from './reviewer.mjs';

function context(task) {
  return [
    'Bu kullanıcı görevi için teslimden önce bağımsız Claude incelemesi zorunludur.',
    'Yalnız bu görev ve kullanıcının istediği sonuç incelenir. Geçmiş sohbetleri, eski işleri veya tüm çalışma dizinini tarayıp gönderme.',
    'codex-claude-koprusu: session_id=' + task.session_id + ', task_id=' + task.task_id,
    'claude_incele aracına hedefi, ilgili çalışmanın içeriğini, kanıtları ve nihai mesajın birebir planlanan metnini delivery alanında ver.',
    'Kod veya dosya değiştiyse ilgili dosyaların mutlak yollarını artifact_paths alanına ekle; içerik veya diff ayrıca draft içinde bulunmalı.',
    'claude_sonuc ile aynı job_id sonucunu tamamlanana kadar bekle. running bir inceleme sonucu değildir.',
    'Haklı eleştirileri düzelt ve aynı task_id ile yeniden incelet; görev başına en fazla üç inceleme çağrısı. Başarısız denemeleri tamamlanmış turdan ayrı bildir. Denetçi başka ajan çağırmaz.',
    'Nihai mesaj reviewed delivery metniyle aynı olmalı. Claude incelemesinin durumunu, tur sayısını ve kalan sorunları kısa belirt.',
    'İnceleme yapılamazsa açıkça "Claude incelemesi: tamamlanamadı." yaz ve nedeni bildir. Test veya canlı doğrulama yapılmış gibi sunma.',
  ].join('\n');
}
function disclosedIncomplete(text) {
  return /Claude incelemesi:\s*(?:tamamlanamadı|kısmi|[^\n]*açık konu)/iu.test(text)
    && !/Claude incelemesi:\s*(?:tamamlandı|onaylandı|geçti)/iu.test(text);
}

export async function handleHook(event, { store = new Store(), reviewer = false } = {}) {
  if (reviewer) return {};
  if (event.hook_event_name === 'UserPromptSubmit') {
    const task = await store.begin(event);
    if (task.skip_review) {
      return {
        hookSpecificOutput: {
          hookEventName: 'UserPromptSubmit',
          additionalContext: 'Kullanıcı bu görev için köprü incelemesini kapattı. Claude inceleme araçlarını kullanma.',
        },
      };
    }
    return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context(task) } };
  }
  if (event.hook_event_name !== 'Stop') return {};
  const task = await store.current(event.session_id);
  // No transcript lookup or retrospective task creation on existing/old chats.
  if (!task || task.skip_review) return {};
  if (event.turn_id !== task.turn_id && !event.stop_hook_active) return {};
  const final = event.last_assistant_message || '';
  const finalHash = final.trim() ? deliveryDigest(final) : null;
  const latest = task.latest;
  const accepted = latest?.status === 'completed'
    && latest.review?.verdict === 'ready'
    && finalHash !== null
    && (latest.delivery_hash === finalHash || latest.visible_delivery_hash === finalHash)
    && await filesMatch(latest.files || []);
  if (accepted) {
    await store.update(task.task_id, (current) => { current.accepted_at = new Date().toISOString(); });
    return {};
  }
  const unavailable = task.last_error || ['failed', 'cancelled'].includes(latest?.status);
  const exhausted = task.attempts >= MAX_ROUNDS && latest?.status !== 'running';
  if ((unavailable || exhausted) && disclosedIncomplete(final)) {
    return { systemMessage: 'Claude denetimi eksik veya açık konulu olarak bildirildi; başarılı inceleme sayılmadı.' };
  }
  if (task.nudges >= MAX_ROUNDS + 2) {
    return { systemMessage: 'Claude incelemesi doğrulanamadı. Tekrarlanan devam çağrıları durduruldu; bu teslim denetlenmiş sayılmaz.' };
  }
  let action;
  if (latest?.status === 'running') {
    action = 'İnceleme çalışıyor. claude_sonuc ile job_id=' + latest.job_id
      + ' sonucunu tamamlanana kadar bekle; yeni inceleme başlatma.';
  } else if (unavailable || exhausted) {
    action = 'Claude denetimi tamamlanamadı veya üç deneme sonunda açık konu kaldı. Sonuçları dürüstçe bildir; '
      + 'nihai mesajda "Claude incelemesi: tamamlanamadı." ifadesini ve nedeni kullan. Yeni tur başlatma.';
  } else {
    action = 'Teslimin güncel ve tamamlanmış Claude onayı yok. Mevcut görevin hedefini, ilgili çalışmayı, '
      + 'kanıtları ve planlanan nihai mesajı claude_incele ile gönder. '
      + 'Mevcut eleştirileri bağımsız değerlendir ve düzelt. Aynı task_id ile en fazla üç tur kullan. '
      + 'Claude incelemesi: tamamlandı ifadesini ancak gerçek completed/ready sonucu ve birebir reviewed delivery için kullan.';
  }
  const reason = '[CLAUDE_REVIEW_CONTINUE task_id=' + task.task_id + ']\n'
    + action + '\nsession_id=' + task.session_id + '\ntask_id=' + task.task_id
    + '\nGeçmiş işler için inceleme başlatma. Sır veya gereksiz kişisel veri gönderme.';
  await store.update(task.task_id, (current) => {
    current.nudges += 1;
    current.continuation_reason = reason;
  });
  return { decision: 'block', reason };
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 2_000_000) throw new Error('Hook input too large');
  }
  const event = JSON.parse(input);
  const result = await handleHook(event, { reviewer: process.env.CODEX_CLAUDE_REVIEWER === '1' });
  process.stdout.write(JSON.stringify(result) + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    // Report missing enforcement, never silently claim that review passed.
    process.stdout.write(JSON.stringify({ systemMessage: 'Claude inceleme kontrolü çalıştırılamadı; denetim tamamlanmış sayılmaz.' }) + '\n');
    process.exitCode = 1;
  });
}
