import { FEATURES } from "../../app/feature-flags";
import { useI18n } from "../../app/i18n";
import { FixPromptIcon } from "../icons";
import { cx, focusRing } from "./ui";

export interface ProblemsSwitchProps {
  shown: "errors" | "layout";
  errors: number;
  layout: number;
  onErrors: () => void;
  onLayout: () => void;
  onFixPrompt: () => void;
}

/** Problems has two lists, errors and sideways scrolling, and a fix prompt that starts empty. */
export function ProblemsSwitch({ shown, errors, layout, onErrors, onLayout, onFixPrompt }: ProblemsSwitchProps) {
  const { t } = useI18n();
  const option = (on: boolean) => cx("flex h-[30px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[11px] px-2 text-[13.5px] font-[650]", on ? "bg-thumb text-on-tape shadow-[0_1px_3px_rgb(18_36_42/0.2)]" : "text-ink", focusRing);
  return (
    <div className="flex shrink-0 items-center gap-1.5 px-[18px] pb-2.5">
      <div role="group" aria-label={t("problemsShow")} className="flex min-w-0 flex-1 rounded-[14px] bg-press p-[3px]">
        <button type="button" data-problems-toggle aria-pressed={shown === "errors"} title={t("problemsTip")} onClick={onErrors} className={option(shown === "errors")}>
          <span className="truncate">{t("problemsErrors")}</span>{errors > 0 && <span className="font-condensed font-medium tabular-nums">{errors}</span>}
        </button>
        {FEATURES.layoutCheck && (
          <button type="button" data-layout-check-toggle aria-pressed={shown === "layout"} title={t("tipCheckLayout")} onClick={onLayout} className={option(shown === "layout")}>
            <span className="truncate">{t("layoutCheck")}</span>{layout > 0 && <span className="font-condensed font-medium tabular-nums">{layout}</span>}
          </button>
        )}
      </div>
      <button type="button" data-fix-prompt-toggle aria-label={t("writeFixPrompt")} title={t("writeFixPrompt")} onClick={onFixPrompt}
        className={cx("grid size-9 shrink-0 place-items-center rounded-[14px] text-ink hover:bg-press", focusRing)}><FixPromptIcon size={18} /></button>
    </div>
  );
}
