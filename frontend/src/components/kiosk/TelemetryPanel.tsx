import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Gauge, Radio, Thermometer, Waves, Zap } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { TelemetryPoint } from '../../schemas/panel';
import { formatChartTick } from '../../utils/format';

interface TelemetryPanelProps {
  latest: TelemetryPoint | null;
  history: TelemetryPoint[];
  timezone: string;
  stale: boolean;
}

interface ChartRow {
  time: string;
  voltage: number;
  current: number;
}

export function TelemetryPanel({ latest, history, timezone, stale }: TelemetryPanelProps) {
  const { t } = useLanguage();
  const { isDark } = useTheme();

  const chartData = useMemo<ChartRow[]>(() => {
    return history.slice(-60).map((pt) => ({
      time: formatChartTick(pt.recorded_at, timezone),
      voltage: Number(pt.panel_voltage_v.toFixed(2)),
      current: Number(pt.panel_current_a.toFixed(2)),
    }));
  }, [history, timezone]);

  const voltageDomain = useMemo<[number, number]>(() => {
    if (chartData.length === 0) return [380, 420];
    const vals = chartData.map((d) => d.voltage);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(4, (max - min) * 0.25);
    return [Math.floor(min - pad), Math.ceil(max + pad)];
  }, [chartData]);

  const currentDomain = useMemo<[number, number]>(() => {
    if (chartData.length === 0) return [0, 160];
    const vals = chartData.map((d) => d.current);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(4, (max - min) * 0.25);
    return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
  }, [chartData]);

  const kpis = [
    {
      key: 'voltage',
      label: t.telemetry.voltage,
      value: latest ? latest.panel_voltage_v.toFixed(1) : '—',
      unit: 'V',
      accent: '#00B8E6',
      icon: Zap,
      warn: latest ? latest.panel_voltage_v > 440 || latest.panel_voltage_v < 360 : false,
    },
    {
      key: 'current',
      label: t.telemetry.current,
      value: latest ? latest.panel_current_a.toFixed(1) : '—',
      unit: 'A',
      accent: '#10B981',
      icon: Activity,
      warn: false,
    },
    {
      key: 'pf',
      label: t.telemetry.powerFactor,
      value: latest?.power_factor != null ? latest.power_factor.toFixed(2) : '—',
      unit: 'cos φ',
      accent: '#005EFF',
      icon: Gauge,
      warn: latest?.power_factor != null ? latest.power_factor < 0.92 : false,
    },
    {
      key: 'freq',
      label: t.telemetry.frequency,
      value: latest?.frequency_hz != null ? latest.frequency_hz.toFixed(2) : '—',
      unit: 'Hz',
      accent: '#64748B',
      icon: Radio,
      warn: false,
    },
    {
      key: 'temp',
      label: t.telemetry.ambientTemp,
      value: latest?.ambient_temp_c != null ? latest.ambient_temp_c.toFixed(1) : '—',
      unit: '°C',
      accent: '#F59E0B',
      icon: Thermometer,
      warn: latest?.ambient_temp_c != null ? latest.ambient_temp_c > 48 : false,
    },
    {
      key: 'thd',
      label: t.telemetry.thdVoltage,
      value: latest?.thd_voltage_pct != null ? latest.thd_voltage_pct.toFixed(1) : '—',
      unit: '%',
      accent: '#00B8E6',
      icon: Waves,
      warn: latest?.thd_voltage_pct != null ? latest.thd_voltage_pct > 5.0 : false,
    },
  ];

  return (
    <section
      className={`vg-card rounded-2xl p-4 flex flex-col gap-3.5 h-full transition-opacity duration-300 ${
        stale ? 'opacity-70' : 'opacity-100'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#005EFF]/12 text-[#005EFF] flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight truncate" style={{ color: 'var(--vg-text)' }}>
              {t.telemetry.sectionTitle}
            </h2>
            <p className="text-[11px] truncate" style={{ color: 'var(--vg-text-muted)' }}>
              {t.telemetry.nominalRef}
            </p>
          </div>
        </div>

        {/* Dual-axis Legend */}
        <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0">
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--vg-text-secondary)' }}>
            <span className="w-2.5 h-2.5 rounded-full bg-[#00B8E6]" />
            {t.telemetry.voltageAxis}
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--vg-text-secondary)' }}>
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
            {t.telemetry.currentAxis}
          </span>
        </div>
      </div>

      {/* 6 Compact Live Electrical KPI Tiles */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {kpis.map((item) => {
          const Icon = item.icon;
          const highlightColor = item.warn ? '#F59E0B' : item.accent;
          return (
            <div
              key={item.key}
              className="rounded-xl px-2.5 py-2 border flex flex-col justify-between gap-1"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: item.warn ? 'rgba(245, 158, 11, 0.42)' : 'var(--vg-border)',
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="text-[10px] font-semibold truncate"
                  style={{ color: 'var(--vg-text-muted)' }}
                  title={item.label}
                >
                  {item.label}
                </span>
                <Icon className="w-3 h-3 shrink-0" style={{ color: highlightColor }} />
              </div>
              <div className="flex items-baseline gap-1 vg-num">
                <span
                  className="text-lg font-extrabold leading-none tracking-tight"
                  style={{ color: item.warn ? '#F59E0B' : 'var(--vg-text)' }}
                >
                  {item.value}
                </span>
                <span className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-subtle)' }}>
                  {item.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dual-Axis Live Rolling Chart (Strict 60-point memory cap) */}
      <div
        className="flex-1 min-h-[175px] rounded-xl border p-2.5 relative"
        style={{
          backgroundColor: 'var(--vg-surface-subtle)',
          borderColor: 'var(--vg-border)',
        }}
        dir="ltr"
      >
        {chartData.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-xs text-[var(--vg-text-muted)]">
            {t.telemetry.noSamples}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 6, left: -14, bottom: 0 }}>
              <defs>
                <linearGradient id="vgVoltageFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00B8E6" stopOpacity={isDark ? 0.34 : 0.24} />
                  <stop offset="100%" stopColor="#00B8E6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 4" stroke="var(--vg-chart-grid)" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fill: 'var(--vg-chart-axis)', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
              />
              <YAxis
                yAxisId="left"
                domain={voltageDomain}
                tick={{ fill: '#00B8E6', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={48}
                tickFormatter={(v: number) => `${v}V`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={currentDomain}
                tick={{ fill: '#10B981', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={46}
                tickFormatter={(v: number) => `${v}A`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0E1629' : '#FFFFFF',
                  borderColor: isDark ? '#334155' : '#E2E8F0',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono, monospace',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                  color: isDark ? '#F1F5F9' : '#08183A',
                }}
                formatter={(value: unknown, name: string) => {
                  const num = typeof value === 'number' ? value.toFixed(1) : String(value);
                  if (name === 'voltage') return [`${num} V`, t.telemetry.voltage];
                  return [`${num} A`, t.telemetry.current];
                }}
              />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="voltage"
                stroke="#00B8E6"
                strokeWidth={2.2}
                fill="url(#vgVoltageFill)"
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 4, fill: '#00DCFF', stroke: '#005EFF', strokeWidth: 2 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="current"
                stroke="#10B981"
                strokeWidth={2.2}
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 4, fill: '#34D399', stroke: '#059669', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}

        <div
          className="pointer-events-none absolute bottom-1.5 right-3 text-[10px] vg-num opacity-70"
          style={{ color: 'var(--vg-text-subtle)' }}
        >
          {chartData.length}/60 {t.telemetry.samplesCount}
        </div>
      </div>
    </section>
  );
}
