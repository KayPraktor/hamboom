#!/usr/bin/env bash
# ★★ probeِ سرورِ تازه: پیش از استقرار بگو این ماشین به کارِ ما می‌آید یا نه.
#
# چیزهایی که از ماشینِ توسعه **حدس‌زدنی نیستند**: یک VM در ایران به کدام مقصدها می‌رسد، و پردازنده و دیسکش در
# برابرِ ماشینی که بار رویش اندازه گرفته شد (M7 گام ۷٫۵) کجاست.
#
# ⚠️ سه گروه سوال دارد و هر سه لازم‌اند:
#   ۱. **پایه‌ها** — بدونِ `postgres:16-alpine` و `redis:7-alpine` استک اصلاً بالا نمی‌آید. نرسید؟ ایمیج‌های خودمان
#      که همیشه با `infra:ship` می‌آیند (ADR-063)؛ همان دستور با `--base` این دو را هم می‌بَرد.
#   ۲. ★★ **مقصدهای runtime** — sms.ir، Object Storage و درگاه. اگر VM به این‌ها نرسد، استقرار بی‌معناست.
#   ۳. **توانِ ماشین** — پردازنده و زمانِ تاییدِ نوشتن روی دیسک.
#
# اجرا **روی خودِ VM، بعد از نصبِ Docker** (RUNBOOK §۱٫۲):
#     bash infra/probe-vm.sh

set -u

PASS=0
FAIL=0
ROWS=()

row() { # نام | حکم | جزئیات
  ROWS+=("$1|$2|$3")
  if [ "$2" = "ok" ]; then PASS=$((PASS + 1)); else FAIL=$((FAIL + 1)); fi
}

# ★ ادعای این تابع دقیقاً یک چیز است: **مسیرِ TCP+TLS تا این میزبان باز است.**
#
# ⚠️ پس **هر** کدِ HTTP اثباتش می‌کند و فقط `000` (بی‌پاسخ) ردش. دو اندازه‌گیری این را
#    ثابت کرد: `HEAD https://ghcr.io/v2/` → **۴۰۵** (متد را نمی‌پذیرد) و
#    `https://api.sms.ir/` → **۴۰۴**. نگارشِ اولِ همین تابع هر دو را «نامعلوم» گزارش
#    می‌کرد، در حالی که هر دو کاملاً در دسترس‌اند. یک probe که ادعایش را با چیزِ
#    دیگری بسنجد، همان سبزِ دروغینی است که کلِ این پروژه دنبالش می‌گردد.
#
# ⊕ GET (نه HEAD) چون بعضی endpointها فقط GET را جواب می‌دهند؛ بدنه دور ریخته می‌شود.
http_reach() {
  local name="$1" url="$2"
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$url" 2>/dev/null)
  case "$code" in
    000) row "$name" "no" "اصلاً وصل نشد (timeout/DNS/بسته)" ;;
    *) row "$name" "ok" "HTTP $code — مسیر باز است" ;;
  esac
}

docker_pull() {
  local name="$1" image="$2"
  local start end out
  start=$(date +%s)
  if out=$(docker pull "$image" 2>&1); then
    end=$(date +%s)
    row "$name" "ok" "pull شد در $((end - start)) ثانیه"
    # ⚠️ postgres و redis **می‌مانند**: چند دقیقه بعد همین‌ها لازم‌اند و دانلودِ دوباره فقط وقت می‌گیرد.
    [ "$image" = "hello-world:latest" ] && docker rmi "$image" >/dev/null 2>&1
  else
    row "$name" "no" "$(echo "$out" | tail -1 | cut -c1-90)"
  fi
}

echo "── probeِ VM — $(date -u '+%Y-%m-%d %H:%M:%SZ') ──"
echo "میزبان: $(hostname) · $(uname -srm)"
if command -v docker >/dev/null 2>&1; then
  echo "docker: $(docker --version 2>&1 | head -1)"
  echo "compose: $(docker compose version 2>&1 | head -1)"
else
  echo "✖ docker نصب نیست — اول RUNBOOK §۱٫۲ را تا نصبِ Docker برو، بعد دوباره این را بزن."
  exit 1
fi
echo "cpu: $(nproc 2>/dev/null || echo '?') · رم: $(free -h 2>/dev/null | awk '/Mem:/{print $2}' || echo '?')"
echo "دیسکِ آزاد: $(df -h / 2>/dev/null | awk 'NR==2{print $4}')"
echo

# ── گروه ۱: ایمیج‌های پایه (پیش‌نیازِ همه‌چیز) ──────────────────────────────
docker_pull "پایه — hello-world (Docker Hub)" "hello-world:latest"
docker_pull "پایه — postgres:16-alpine" "postgres:16-alpine"
docker_pull "پایه — redis:7-alpine" "redis:7-alpine"

# ── گروه ۲: ★★ مقصدهای runtime — بدونِ این‌ها استقرار بی‌معناست ─────────────
http_reach "runtime — sms.ir" "https://api.sms.ir/"
http_reach "runtime — Object Storageِ آروان" "https://s3.ir-thr-at1.arvanstorage.ir/"
http_reach "runtime — زرین‌پال (فقط اگر درگاه است)" "https://payment.zarinpal.com/"

# ── گروه ۳: توانِ ماشین، در برابرِ ماشینِ تمرین (M7 گام ۷٫۵: ۵۰ تا ۱۰۰ کاربرِ فعال) ───────
#
# هر دو داخلِ ایمیجِ postgres اجرا می‌شوند تا روی هر توزیعی **همان** برنامه سنجیده شود. مرز = نصفِ توانِ ماشینِ تمرین.
CPU_REF=3.2 # ثانیه
DISK_REF=250 # نوشتنِ تاییدشده در ثانیه
cpu=$(docker run --rm postgres:16-alpine sh -c 'time awk "BEGIN{for(i=0;i<5000000;i++)s+=i%7}"' 2>&1 | awk '/real/{print $3+0}')
if [ -n "$cpu" ]; then
  verdict=$(awk -v c="$cpu" -v r="$CPU_REF" 'BEGIN{print (c<=2*r)?"ok":"no"}')
  row "پردازنده (یک هسته)" "$verdict" "${cpu} ثانیه؛ ماشینِ تمرین ${CPU_REF} (کمتر بهتر، تا دو برابر قبول)"
else
  row "پردازنده (یک هسته)" "?" "اندازه‌گیری نشد (ایمیجِ postgres نیامد)"
fi
t0=$(date +%s%N)
if dd if=/dev/zero of=/var/tmp/hamboom-probe bs=8k count=500 oflag=dsync 2>/dev/null; then
  ops=$(( 500 * 1000000000 / ( $(date +%s%N) - t0 ) ))
  verdict=ok; [ "$ops" -lt $((DISK_REF / 2)) ] && verdict=no
  row "دیسک (نوشتنِ تاییدشده)" "$verdict" "${ops} در ثانیه؛ ماشینِ تمرین ${DISK_REF} (بیشتر بهتر، تا نصفش قبول)"
else
  row "دیسک (نوشتنِ تاییدشده)" "?" "اندازه‌گیری نشد"
fi
rm -f /var/tmp/hamboom-probe

echo
printf '%-52s %-5s %s\n' "چه چیزی" "حکم" "جزئیات"
printf '%.0s─' {1..100}; echo
for r in "${ROWS[@]}"; do
  IFS='|' read -r n v d <<<"$r"
  mark="✔"; [ "$v" = "no" ] && mark="✖"; [ "$v" = "?" ] && mark="⚠"
  printf '%-52s %-5s %s\n' "$n" "$mark" "$d"
done
echo
echo "خلاصه: $PASS قبول · $FAIL رد/نامعلوم"
