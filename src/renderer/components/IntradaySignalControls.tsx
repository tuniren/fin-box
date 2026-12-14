import { Popover, Switch, Tooltip } from "antd";
import { SlidersHorizontal } from "lucide-react";
import { defaultIntradaySignalOptions, normalizeIntradaySignalOptions, type IntradaySignalOptions } from "../../shared/intradaySignals";
import { useI18n, type TranslationKey } from "../i18n";

export function IntradaySignalControls({ enabled, options, onEnabledChange, onOptionsChange }: {
  enabled: boolean; options: IntradaySignalOptions; onEnabledChange: (enabled: boolean) => void;
  onOptionsChange: (options: IntradaySignalOptions) => void;
}) {
  const { t } = useI18n();
  const fields: Array<{ key: keyof IntradaySignalOptions; label: TranslationKey; min: number; max: number; step: number; scale?: number }> = [
    { key: "window", label: "minute.signalWindow", min: 5, max: 120, step: 1 },
    { key: "volumeMultiplier", label: "minute.signalVolume", min: 1, max: 10, step: 0.1 },
    { key: "accumulationPressure", label: "minute.signalPressure", min: 5, max: 100, step: 5, scale: 100 },
    { key: "maxRangePercent", label: "minute.signalRange", min: 0.1, max: 5, step: 0.1 },
    { key: "cooldown", label: "minute.signalCooldown", min: 1, max: 120, step: 1 }
  ];
  return <>
    <Tooltip title={t("minute.signalHelp")} trigger={["hover", "focus"]}>
      <label className="chart-indicator-toggle"><Switch size="small" aria-label={t("minute.priceVolumeSignals")} checked={enabled} onChange={onEnabledChange} />{t("minute.priceVolumeSignals")}</label>
    </Tooltip>
    <Popover trigger="click" title={t("minute.signalSettings")} content={<div className="signal-settings">
      {fields.map(field => <label key={field.key}><span>{t(field.label)}</span><input type="number" aria-label={t(field.label)} min={field.min} max={field.max} step={field.step} value={options[field.key] * (field.scale ?? 1)} onChange={event => {
        if (event.target.value === "") return;
        onOptionsChange(normalizeIntradaySignalOptions({ ...options, [field.key]: Number(event.target.value) / (field.scale ?? 1) }));
      }} /></label>)}
      <button type="button" className="tool-button" onClick={() => onOptionsChange({ ...defaultIntradaySignalOptions })}>{t("minute.signalDefaults")}</button>
    </div>}>
      <button type="button" className="icon-tool compact signal-settings-button" aria-label={t("minute.signalSettings")}><SlidersHorizontal size={14} /></button>
    </Popover>
  </>;
}
