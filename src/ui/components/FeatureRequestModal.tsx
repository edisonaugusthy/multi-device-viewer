import { useI18n } from "../../app/i18n";
import { FEATURE_REQUEST_URL } from "../../domain/review/review-coordinator";
import { LightbulbIcon, OpenInTabIcon } from "../icons";
import { Dialog } from "./Dialog";
import { cx, focusRing } from "./ui";

export function FeatureRequestModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog
      title={t("featureRequestTitle")} onClose={onClose}
      className="max-[370px]:[&>header]:px-4 max-[370px]:[&>footer]:px-3 pointer-coarse:[&>header>button]:size-11"
      hero={<span aria-hidden="true" className="grid size-[38px] place-items-center rounded-full border border-line-soft bg-surface text-[#b35d06] shadow-float dark:text-star">
        <LightbulbIcon size={20} />
      </span>}
      description={<span className="whitespace-pre-line">{t("featureRequestDescription")}</span>}
      footer={<>
        <button type="button" onClick={onClose}
          className={cx("min-h-8 shrink-0 rounded-lg px-2 text-xs font-medium text-muted underline-offset-4 hover:text-ink hover:underline max-[370px]:px-1 pointer-coarse:min-h-11", focusRing)}>
          {t("featureRequestDecline")}
        </button>
        <a href={FEATURE_REQUEST_URL} target="_blank" rel="noopener noreferrer" onClick={onClose}
          className={cx("ms-auto inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-1 text-center text-[13px] font-semibold leading-5 text-on-primary hover:opacity-90 max-[370px]:px-3 pointer-coarse:min-h-11", focusRing)}>
          <span className="max-[336px]:hidden">{t("featureRequestCta")}</span>
          <span className="hidden max-[336px]:inline">{t("featureRequestCtaShort")}</span>
          <OpenInTabIcon size={14} className="shrink-0 opacity-75" />
        </a>
      </>}
    />
  );
}
