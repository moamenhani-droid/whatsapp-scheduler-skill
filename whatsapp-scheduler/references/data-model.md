# نموذج البيانات (`data.db` — SQLite، وضع WAL)

`database.js` ينشئ الجداول بـ`CREATE TABLE IF NOT EXISTS` ويضيف الأعمدة الناقصة بـ`ALTER TABLE` (ترقية تلقائية للقواعد القديمة).
**لا تنسخ `data.db` بين بيئات** — هو حالة الإنتاج. للنسخ الاحتياطي انسخ `data.db` و`data.db-wal` و`data.db-shm` معاً أثناء توقّف التطبيق،
أو استعمل `sqlite3 data.db ".backup out.db"`.

| الجدول | الغرض | أعمدة مهمة |
|---|---|---|
| `messages` | الرسائل المجدولة | `recipients` (JSON)، `section`، `msg_type`، `text`، `file_path`/`file_name`، `schedule_type`، `scheduled_utc`، `rule_times` (JSON)، `rule_dow`، `rule_dom`، `rule_month`، `rule_interval_days`، `exclude_dows`، `scheduled_display`، `status`، `last_run`، `run_count`، `error` |
| `sections` | الأقسام | `name` UNIQUE، `members` (JSON) |
| `templates` | القوالب | `name`، `content` |
| `settings` | مخزن مفتاح/قيمة (JSON) لإعدادات الميزات وحالتها | `key` PK، `value` |
| `sales_report_snapshots` | لقطة لكل دورة تقرير متبقي | `report_date`، `captured_at`، `hour_label`، `items_json`، `totals_json` |
| `sales_out_events` | أول وقت نفاد لكل صنف يومياً | UNIQUE(`report_date`,`item_code`) |
| `sales_return_events` | عودة صنف للبيع يومياً | UNIQUE(`report_date`,`item_code`)، `added` |
| `error_log` | سجلّ الأخطاء (آخر ~1000) | `ts`، `source`، `message` |
| `send_stats` | عدّاد الرسائل المرسلة لكل يوم (بغداد) | **محمي بمشغّلَين: لا حذف ولا إنقاص** |

أعمدة قديمة للتوافق: `recipient_type/recipient_id/recipient_label`، `rule_time`.

## مفاتيح `settings`
| البادئة | المفاتيح |
|---|---|
| تقرير المتبقي | `sales_report_enabled`، `sales_report_recipients` (+ `sales_report_recipient` قديم)، `sales_report_config`، `sales_report_last_run`، `sales_report_last_error`، `sales_report_run_count` |
| تقرير المبيعات | `sales_daily_enabled`، `sales_daily_recipients`، `sales_daily_config`، `sales_daily_last_run`، `sales_daily_last_error`، `sales_daily_run_count` |
| تنبيه المطر | `weather_alert_enabled`، `weather_alert_recipients`، `weather_alert_config`، `weather_alert_state` (`{sentLevel,sentAt,dryChecks}`)، `weather_alert_last_reading`، `weather_alert_last_alert`، `weather_alert_alert_count`، `weather_alert_last_error` |
| الجدولة | `pending_retries` — قائمة إعادة الإرسال بعد انقطاع الاتصال |

**تنبيه:** `*_enabled` تبقى `false` بعد الإيقاف حتى عبر إعادة التشغيل. لإعادة التفعيل من السيرفر:
```bash
node -e "require('./database').setSalesReportSettings({enabled:true})"
```
ثم `pm2 restart whatsapp-scheduler`.
