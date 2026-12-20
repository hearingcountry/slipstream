// Tree-shaken Apache ECharts Core + Slipstream Dark Pit-Wall Theme
import * as echarts from "echarts/core";
import {
  BarChart,
  BoxplotChart,
  CustomChart,
  EffectScatterChart,
  LineChart,
  LinesChart,
  MapChart,
  RadarChart,
  ScatterChart,
} from "echarts/charts";
import {
  AxisPointerComponent,
  DataZoomComponent,
  GeoComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  RadarComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { LabelLayout, UniversalTransition } from "echarts/features";

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  EffectScatterChart,
  BoxplotChart,
  CustomChart,
  RadarChart,
  MapChart,
  LinesChart,
  GridComponent,
  GeoComponent,
  RadarComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  AxisPointerComponent,
  GraphicComponent,
  TitleComponent,
  CanvasRenderer,
  LabelLayout,
  UniversalTransition,
]);

export const SLIPSTREAM_ECHARTS_THEME = "slipstream-dark";

echarts.registerTheme(SLIPSTREAM_ECHARTS_THEME, {
  backgroundColor: "transparent",
  textStyle: {
    fontFamily: '"Chakra Petch", sans-serif',
    color: "#cbd5e1",
  },
  title: {
    textStyle: {
      color: "#e6e8ec",
      fontFamily: '"Chakra Petch", sans-serif',
      fontSize: 12,
      fontWeight: 600,
    },
  },
  legend: {
    textStyle: {
      color: "#94a3b8",
      fontSize: 11,
    },
    pageTextStyle: { color: "#94a3b8" },
    pageIconColor: "#cbd5e1",
    pageIconInactiveColor: "#475569",
  },
  tooltip: {
    confine: true,
    backgroundColor: "rgba(12, 15, 22, 0.96)",
    borderColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    padding: [8, 11],
    textStyle: {
      color: "#e6e8ec",
      fontSize: 11,
    },
  },
  categoryAxis: {
    axisLine: { lineStyle: { color: "rgba(255, 255, 255, 0.09)" } },
    axisTick: { show: false },
    axisLabel: { color: "#8b93a7", fontSize: 10, fontFamily: '"Chakra Petch", sans-serif' },
    splitLine: { show: false },
  },
  valueAxis: {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: "#8b93a7", fontSize: 10, fontFamily: '"Chakra Petch", sans-serif' },
    splitLine: { lineStyle: { color: "rgba(255, 255, 255, 0.05)", type: "solid" } },
  },
});

export { echarts };
export type { ECharts, EChartsCoreOption as EChartsOption } from "echarts/core";
