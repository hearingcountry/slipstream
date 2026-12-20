import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from "@hugeicons/react";
import {
  ActivityIcon,
  Alert02Icon,
  AlertCircleIcon,
  AlertDiamondIcon,
  ArrowDataTransferHorizontalIcon,
  ArrowDownIcon,
  ArrowExpandDiagonal01Icon,
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowShrinkIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  AwardIcon,
  BarChartIcon,
  Building02Icon,
  CalendarIcon,
  CheckIcon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CircleDotIcon,
  ClockIcon,
  CloudRainIcon,
  CompassIcon,
  CornerDownRightIcon,
  CpuIcon,
  CrosshairIcon,
  CrownIcon,
  DashboardSpeed01Icon,
  DiscIcon,
  DownloadIcon,
  DropletsIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  FileCheckIcon,
  FilmIcon,
  FlagIcon,
  FlameIcon,
  GitCompareArrowsIcon,
  Globe02Icon,
  GlobeIcon,
  Grid3X3Icon,
  HeadphonesIcon,
  HelpCircleIcon,
  HistoryIcon,
  InfoIcon,
  LayersIcon,
  Link02Icon,
  ListOrderedIcon,
  LoaderCircleIcon,
  MapPinIcon,
  Menu01Icon,
  MicIcon,
  MinusIcon,
  MoonIcon,
  MountainIcon,
  PauseIcon,
  PlaneIcon,
  PlayIcon,
  PlusIcon,
  RadarIcon,
  RadioIcon,
  RadioTowerIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  RouteIcon,
  SearchIcon,
  BookOpen01Icon,
  SidebarLeftIcon,
  Home01Icon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SunIcon,
  SunsetIcon,
  SwordsIcon,
  TagIcon,
  TargetIcon,
  ThermometerIcon,
  TimerIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  TrophyIcon,
  UserXIcon,
  UsersIcon,
  VolumeHighIcon,
  VolumeXIcon,
  WindIcon,
  WrenchIcon,
  XIcon,
  ZapIcon,
} from "@hugeicons/core-free-icons";

type IconProps = Omit<HugeiconsIconProps, "icon">;
export type AppIconComponent = React.ComponentType<IconProps>;

function createIcon(icon: IconSvgElement): AppIconComponent {
  return (props) => <HugeiconsIcon icon={icon} size={20} strokeWidth={1.7} aria-hidden="true" {...props} />;
}

export const Menu = createIcon(Menu01Icon);
export const Activity = createIcon(ActivityIcon);
export const AlertCircle = createIcon(AlertCircleIcon);
export const AlertOctagon = createIcon(AlertDiamondIcon);
export const AlertTriangle = createIcon(Alert02Icon);
export const ArrowDown = createIcon(ArrowDownIcon);
export const ArrowLeft = createIcon(ArrowLeftIcon);
export const ArrowLeftRight = createIcon(ArrowLeftRightIcon);
export const ArrowRight = createIcon(ArrowRightIcon);
export const ArrowRightLeft = createIcon(ArrowDataTransferHorizontalIcon);
export const ArrowUp = createIcon(ArrowUpIcon);
export const ArrowUpDown = createIcon(ArrowUpDownIcon);
export const ArrowUpRight = createIcon(ArrowUpRightIcon);
export const Award = createIcon(AwardIcon);
export const BarChart3 = createIcon(BarChartIcon);
export const Building2 = createIcon(Building02Icon);
export const Calendar = createIcon(CalendarIcon);
export const Check = createIcon(CheckIcon);
export const CheckCircle2 = createIcon(CheckmarkCircle02Icon);
export const ChevronDown = createIcon(ChevronDownIcon);
export const ChevronLeft = createIcon(ChevronLeftIcon);
export const ChevronRight = createIcon(ChevronRightIcon);
export const ChevronUp = createIcon(ChevronUpIcon);
export const CircleDot = createIcon(CircleDotIcon);
export const CircleHelp = createIcon(HelpCircleIcon);
export const Clock = createIcon(ClockIcon);
export const CloudRain = createIcon(CloudRainIcon);
export const Compass = createIcon(CompassIcon);
export const CornerDownRight = createIcon(CornerDownRightIcon);
export const Cpu = createIcon(CpuIcon);
export const Crosshair = createIcon(CrosshairIcon);
export const Crown = createIcon(CrownIcon);
export const Disc = createIcon(DiscIcon);
export const Download = createIcon(DownloadIcon);
export const Droplets = createIcon(DropletsIcon);
export const ExternalLink = createIcon(ExternalLinkIcon);
export const Eye = createIcon(EyeIcon);
export const EyeOff = createIcon(EyeOffIcon);
export const FileCheck2 = createIcon(FileCheckIcon);
export const Film = createIcon(FilmIcon);
export const Flag = createIcon(FlagIcon);
export const Flame = createIcon(FlameIcon);
export const Gauge = createIcon(DashboardSpeed01Icon);
export const GitCompareArrows = createIcon(GitCompareArrowsIcon);
export const Globe = createIcon(GlobeIcon);
export const Globe2 = createIcon(Globe02Icon);
export const Grid3X3 = createIcon(Grid3X3Icon);
export const Headphones = createIcon(HeadphonesIcon);
export const History = createIcon(HistoryIcon);
export const Info = createIcon(InfoIcon);
export const Layers = createIcon(LayersIcon);
export const Link2 = createIcon(Link02Icon);
export const ListOrdered = createIcon(ListOrderedIcon);
export const Loader2 = createIcon(LoaderCircleIcon);
export const MapPin = createIcon(MapPinIcon);
export const Maximize2 = createIcon(ArrowExpandDiagonal01Icon);
export const Mic = createIcon(MicIcon);
export const Minimize2 = createIcon(ArrowShrinkIcon);
export const Minus = createIcon(MinusIcon);
export const Moon = createIcon(MoonIcon);
export const Mountain = createIcon(MountainIcon);
export const Pause = createIcon(PauseIcon);
export const Plane = createIcon(PlaneIcon);
export const Play = createIcon(PlayIcon);
export const Plus = createIcon(PlusIcon);
export const Radar = createIcon(RadarIcon);
export const Radio = createIcon(RadioIcon);
export const RadioTower = createIcon(RadioTowerIcon);
export const RefreshCw = createIcon(RefreshCwIcon);
export const RotateCcw = createIcon(RotateCcwIcon);
export const Route = createIcon(RouteIcon);
export const Search = createIcon(SearchIcon);
export const BookOpen = createIcon(BookOpen01Icon);
export const PanelLeft = createIcon(SidebarLeftIcon);
export const Home = createIcon(Home01Icon);
export const ShieldAlert = createIcon(ShieldAlertIcon);
export const ShieldCheck = createIcon(ShieldCheckIcon);
export const SlidersHorizontal = createIcon(SlidersHorizontalIcon);
export const Sparkles = createIcon(SparklesIcon);
export const Sun = createIcon(SunIcon);
export const Sunset = createIcon(SunsetIcon);
export const Swords = createIcon(SwordsIcon);
export const Tag = createIcon(TagIcon);
export const Target = createIcon(TargetIcon);
export const Thermometer = createIcon(ThermometerIcon);
export const Timer = createIcon(TimerIcon);
export const TrendingDown = createIcon(TrendingDownIcon);
export const TrendingUp = createIcon(TrendingUpIcon);
export const Trophy = createIcon(TrophyIcon);
export const UserX = createIcon(UserXIcon);
export const Users = createIcon(UsersIcon);
export const Volume2 = createIcon(VolumeHighIcon);
export const VolumeX = createIcon(VolumeXIcon);
export const Wind = createIcon(WindIcon);
export const Wrench = createIcon(WrenchIcon);
export const X = createIcon(XIcon);
export const Zap = createIcon(ZapIcon);
