/**
 * @mindattic/electron-react: the kit's React controls. Wrap the app in <KitProvider> and import
 * "@mindattic/electron-react/styles.css" once; every control is plain CSS on the --ma-* tokens with ma- class names.
 */
export { cx, type ClassValue } from "./cx.js";
export { KitProvider, ThemeContext, type KitProviderProps, type ThemeChoice, type ThemeContextValue } from "./KitProvider.js";
export { useTheme } from "./useTheme.js";
export { Portal, type PortalProps } from "./Portal.js";
export { useFocusTrap, tabbableElements, type FocusTrapOptions } from "./a11y/useFocusTrap.js";
export {
  useRovingFocus,
  nextEnabledIndex,
  type RovingFocus,
  type RovingFocusOptions,
  type RovingItemProps,
  type RovingOrientation,
} from "./a11y/useRovingFocus.js";
export { VisuallyHidden, type VisuallyHiddenProps } from "./a11y/VisuallyHidden.js";
export {
  BridgeProvider,
  BridgeContext,
  BridgeRegistryContext,
  createBridge,
  useBridge,
  useBridges,
  type Bridge,
  type BridgeContextValue,
  type BridgeProviderProps,
  type CreateBridgeOptions,
} from "./hooks/BridgeProvider.js";
export type {
  ShellApi,
  ShellCapabilities,
  ShellNotification,
  ShellVersions,
  ShellZoomApi,
  PickedFile,
} from "./platform/ShellApi.js";
export { electronShell } from "./platform/electronShell.js";
export { browserShell } from "./platform/browserShell.js";
export {
  platform,
  setPlatform,
  usePlatform,
  PlatformContext,
  PlatformProvider,
  type PlatformProviderProps,
} from "./platform/usePlatform.js";
export { useHostState } from "./hooks/useHostState.js";
export { useHostCall, type HostCall } from "./hooks/useHostCall.js";
export { useHostEvent } from "./hooks/useHostEvent.js";
export { useConnectionState } from "./hooks/useConnectionState.js";
export { createHostHooks, type HostHooks, type HostHooksOptions } from "./hooks/createHostHooks.js";
export { useCloseGuard } from "./hooks/useCloseGuard.js";
export { usePersistedState, type PersistedStateOptions } from "./hooks/usePersistedState.js";
export { useShortcut, parseShortcut, matchesShortcut, type ShortcutOptions } from "./hooks/useShortcut.js";
export { useControllableState } from "./useControllableState.js";
export { mergeRefs } from "./mergeRefs.js";
export {
  FormRow,
  FormFieldContext,
  useFormField,
  type FormRowProps,
  type FormField,
  type FormFieldProps,
  type FormFieldContextValue,
} from "./controls/FormRow/FormRow.js";
export { Textbox, type TextboxProps } from "./controls/Textbox/Textbox.js";
export { TextArea, type TextAreaProps } from "./controls/TextArea/TextArea.js";
export { NumberBox, type NumberBoxProps } from "./controls/NumberBox/NumberBox.js";
export { Popover, type PopoverProps, type PopoverSide, type PopoverAlign } from "./primitives/Popover.js";
export {
  Listbox,
  listNavigation,
  optionId,
  useTypeahead,
  type ListOption,
  type ListboxProps,
} from "./primitives/Listbox.js";
export { Select, type SelectProps } from "./controls/Select/Select.js";
export { Combo, type ComboProps } from "./controls/Combo/Combo.js";
export { Checkbox, type CheckboxProps } from "./controls/Checkbox/Checkbox.js";
export { Toggle, type ToggleProps } from "./controls/Toggle/Toggle.js";
export { Radio, RadioGroup, type RadioProps, type RadioGroupProps } from "./controls/Radio/Radio.js";
export { Range, type RangeProps } from "./controls/Range/Range.js";
export { Chip, type ChipProps } from "./controls/Chip/Chip.js";
export { Button, type ButtonProps } from "./controls/Button/Button.js";
export { IconButton, type IconButtonProps } from "./controls/Button/IconButton.js";
export { ToolButton, type ToolButtonProps } from "./controls/Button/ToolButton.js";
export {
  registerButtonVariant,
  buttonVariant,
  buttonVariantNames,
  type ButtonVariant,
  type ButtonVariants,
  type ButtonVariantSpec,
} from "./controls/Button/variants.js";
export {
  registerButtonPreset,
  buttonPreset,
  buttonPresetNames,
  type ButtonPreset,
  type ButtonPresets,
  type ButtonPresetSpec,
  type ButtonSize,
} from "./controls/Button/presets.js";
export { TitleBar, type TitleBarProps, type TitleBarWindowApi } from "./controls/TitleBar/TitleBar.js";
export {
  TabStrip,
  tabIds,
  reorderKeys,
  TAB_DRAG_TYPE,
  type TabItem,
  type TabStatus,
  type TabPlacement,
  type TabStripProps,
} from "./controls/TabStrip/TabStrip.js";
export { Tabs, type TabsItem, type TabsProps } from "./controls/Tabs/Tabs.js";
export { Sidebar, type SidebarProps } from "./controls/Sidebar/Sidebar.js";
export { StatusBar, StatusBarItem, type StatusBarProps, type StatusBarItemProps } from "./controls/StatusBar/StatusBar.js";
export { Splitter, type SplitterProps } from "./controls/Splitter/Splitter.js";
export {
  useVirtualRows,
  type VirtualRow,
  type VirtualRows,
  type VirtualRowsOptions,
  type ScrollAlign,
} from "./primitives/useVirtualRows.js";
export {
  useSelection,
  nextSelection,
  rangeKeys,
  type Selection,
  type SelectionMode,
  type SelectionOptions,
  type SelectModifiers,
} from "./primitives/selection.js";
export {
  useRowDrag,
  dropPositionAt,
  setDragKeys,
  getDragKeys,
  autoScrollOnDrag,
  pastDragThreshold,
  DEFAULT_DRAG_THRESHOLD,
  ITEMS_DRAG_TYPE,
  type DropPosition,
  type DropTarget,
  type ItemsDrop,
  type RowDrag,
  type RowDragOptions,
  type RowDragProps,
} from "./primitives/dragDrop.js";
export { ListView, type ListViewProps, type ListRowState } from "./controls/ListView/ListView.js";
export { Modal, type ModalProps, type ModalCloseReason } from "./controls/Modal/Modal.js";
export { Dialog, DialogHost, type DialogProps, type DialogAction } from "./controls/Dialog/Dialog.js";
export {
  alert,
  confirm,
  prompt,
  openFile,
  pickFiles,
  saveFile,
  type AlertOptions,
  type ConfirmOptions,
  type PromptOptions,
} from "./services/dialogs.js";
export { copyText } from "./services/copyText.js";
export {
  TreeView,
  treeFromPaths,
  leafKeys,
  type TreeNode,
  type TreeRowState,
  type TreeViewProps,
} from "./controls/TreeView/TreeView.js";
export { ToastHost, type ToastHostProps } from "./controls/Toast/Toast.js";
export { toast, dismissToast, type ToastOptions, type ToastAction, type ToastKind } from "./controls/Toast/toastStore.js";
export { Tooltip, type TooltipProps, type TooltipSide, type TooltipChildProps } from "./controls/Tooltip/Tooltip.js";
export { ProgressBar, type ProgressBarProps } from "./controls/ProgressBar/ProgressBar.js";
export { Spinner, type SpinnerProps } from "./controls/Spinner/Spinner.js";
export {
  Menu,
  MenuPanel,
  menuItemType,
  formatAccelerator,
  toMenuItemModel,
  findMenuItem,
  runMenuItem,
  type MenuItem,
  type MenuProps,
  type MenuPanelProps,
  type MenuFocus,
  type MenuCommandHandler,
} from "./controls/Menu/Menu.js";
export { MenuBar, type MenuBarProps } from "./controls/MenuBar/MenuBar.js";
export {
  CommandPalette,
  paletteEntries,
  type CommandPaletteItem,
  type CommandPaletteEntry,
  type CommandPaletteProps,
} from "./controls/CommandPalette/CommandPalette.js";
export { fuzzyMatch, type FuzzyMatch } from "./controls/CommandPalette/fuzzyMatch.js";
export { ContextMenu, type ContextMenuProps } from "./controls/ContextMenu/ContextMenu.js";
export { Card, type CardProps } from "./controls/Card/Card.js";
export { AddressBar, type AddressBarProps, type AddressBarAction } from "./controls/AddressBar/AddressBar.js";
export { normalizeAddress } from "./controls/AddressBar/normalizeAddress.js";
export {
  EmbeddedBrowser,
  type EmbeddedBrowserProps,
  type EmbeddedBrowserHandle,
} from "./controls/EmbeddedBrowser/EmbeddedBrowser.js";
export { useEmbeddedBrowser, type EmbeddedBrowserBinding } from "./controls/EmbeddedBrowser/useEmbeddedBrowser.js";
export { EmptyState, type EmptyStateProps } from "./controls/EmptyState/EmptyState.js";
export { Badge, type BadgeProps, type BadgeKind } from "./controls/Badge/Badge.js";
export {
  registerBadgeVariant,
  badgeVariant,
  badgeVariantNames,
  type BadgeVariants,
  type BadgeVariantSpec,
} from "./controls/Badge/variants.js";
export { Avatar, type AvatarProps } from "./controls/Avatar/Avatar.js";
export { Toolbar, type ToolbarItem, type ToolbarOrientation, type ToolbarProps } from "./controls/Toolbar/Toolbar.js";
