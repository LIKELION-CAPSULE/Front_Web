import { SearchIcon } from './search-icon'
import { HouseIcon } from './house-icon'
import { ChartColumnIcon } from './chart-column-icon'
import { HeartIcon } from './heart-icon'
import { ArrowRightIcon } from './arrow-right-icon'
import { ChevronRightIcon } from './chevron-right-icon'
import { ChevronsUpDownIcon } from './chevrons-up-down-icon'
import { BookmarkIcon } from './bookmark-icon'
import { ClockIcon } from './clock-icon'
import { CalendarDaysIcon } from './calendar-days-icon'
import { SparklesIcon } from './sparkles-icon'
import { CoinsIcon } from './coins-icon'
import { PauseIcon } from './pause-icon'
import { SquareIcon } from './square-icon'
import { PhoneOffIcon } from './phone-off-icon'
import { ZoomInIcon } from './zoom-in-icon'
import { MessageCircleIcon } from './message-circle-icon'
import { GiftIcon } from './gift-icon'
import { CheckIcon } from './check-icon'
import { TriangleAlertIcon } from './triangle-alert-icon'
import { InfoIcon } from './info-icon'
import { EllipsisIcon } from './ellipsis-icon'
import { CircleQuestionMarkIcon } from './circle-question-mark-icon'
import { VideoIcon } from './video-icon'
import { VideoOffIcon } from './video-off-icon'
import { MicIcon } from './mic-icon'
import { MicOffIcon } from './mic-off-icon'
import { UserRoundIcon } from './user-round-icon'
import { SlidersHorizontalIcon } from './sliders-horizontal-icon'
import { MaximizeIcon } from './maximize-icon'
import { MinimizeIcon } from './minimize-icon'
import { PictureInPictureIcon } from './picture-in-picture-icon'
import { PictureInPictureExitIcon } from './picture-in-picture-exit-icon'
import { MoonIcon } from './moon-icon'
import { CoffeeIcon } from './coffee-icon'
import { LockKeyholeIcon } from './lock-keyhole-icon'
import { XIcon } from './x-icon'
import { BanIcon } from './ban-icon'
import { DropletIcon } from './droplet-icon'
import { ImageIcon } from './image-icon'
import { CopyIcon } from './copy-icon'
import { PhoneIcon } from './phone-icon'
import { BellIcon } from './bell-icon'
import { Volume2Icon } from './volume-2-icon'
import { VolumeXIcon } from './volume-x-icon'
import { CircleAlertIcon } from './circle-alert-icon'
import { LinkIcon } from './link-icon'
import { UsersIcon } from './users-icon'
import { TrashIcon } from './trash-icon'
import { DownloadIcon } from './download-icon'
import { TargetIcon } from './target-icon'
import { HandIcon } from './hand-icon'

export const animatedIcons = {
  search: SearchIcon,
  home: HouseIcon,
  chart: ChartColumnIcon,
  heart: HeartIcon,
  arrow: ArrowRightIcon,
  chevron: ChevronRightIcon,
  chevronsVertical: ChevronsUpDownIcon,
  bookmark: BookmarkIcon,
  clock: ClockIcon,
  calendar: CalendarDaysIcon,
  sparkle: SparklesIcon,
  coin: CoinsIcon,
  pause: PauseIcon,
  stop: SquareIcon,
  phoneOff: PhoneOffIcon,
  zoomIn: ZoomInIcon,
  chat: MessageCircleIcon,
  gift: GiftIcon,
  check: CheckIcon,
  warning: TriangleAlertIcon,
  info: InfoIcon,
  more: EllipsisIcon,
  help: CircleQuestionMarkIcon,
  video: VideoIcon,
  videoOff: VideoOffIcon,
  microphone: MicIcon,
  microphoneOff: MicOffIcon,
  user: UserRoundIcon,
  sliders: SlidersHorizontalIcon,
  expand: MaximizeIcon,
  shrink: MinimizeIcon,
  pip: PictureInPictureIcon,
  pipExit: PictureInPictureExitIcon,
  moon: MoonIcon,
  coffee: CoffeeIcon,
  lock: LockKeyholeIcon,
  close: XIcon,
  ban: BanIcon,
  droplet: DropletIcon,
  image: ImageIcon,
  copy: CopyIcon,
  phone: PhoneIcon,
  bell: BellIcon,
  volume: Volume2Icon,
  volumeOff: VolumeXIcon,
  error: CircleAlertIcon,
  link: LinkIcon,
  users: UsersIcon,
  trash: TrashIcon,
  download: DownloadIcon,
  focus: TargetIcon,
  hand: HandIcon,
} as const

export type IconName = keyof typeof animatedIcons
