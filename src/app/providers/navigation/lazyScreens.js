import { lazyScreen } from './lazyScreen';

export const ProfileEdit = lazyScreen(() =>
    import('@screens/profile/ui/ProfileEditScreen').then((mod) => ({ default: mod.ProfileEdit }))
);

export const ChangePasswordScreen = lazyScreen(() =>
    import('@screens/profile/ui/ChangePasswordScreen').then((mod) => ({ default: mod.ChangePasswordScreen }))
);

export const SettingsScreen = lazyScreen(() =>
    import('@screens/profile/ui/SettingsScreen').then((mod) => ({ default: mod.SettingsScreen }))
);

export const NotificationSettings = lazyScreen(() =>
    import('@screens/profile/ui/NotificationSettingsScreen/ui/NotificationSettings').then((mod) => ({ default: mod.NotificationSettings }))
);

export const AboutAppScreen = lazyScreen(() =>
    import('@screens/profile/ui/AboutAppScreen').then((mod) => ({ default: mod.AboutAppScreen }))
);

export const HelpCenterScreen = lazyScreen(() =>
    import('@screens/help/ui/HelpCenterScreen').then((mod) => ({ default: mod.HelpCenterScreen }))
);

export const AppWishesScreen = lazyScreen(() =>
    import('@screens/help/ui/AppWishesScreen').then((mod) => ({ default: mod.AppWishesScreen }))
);

export const AssistantChatScreen = lazyScreen(() =>
    import('@screens/ai-assistant/ui/AssistantChatScreen').then((mod) => ({ default: mod.AssistantChatScreen }))
);

export const AssistantProfileScreen = lazyScreen(() =>
    import('@screens/ai-assistant/ui/AssistantProfileScreen').then((mod) => ({ default: mod.AssistantProfileScreen }))
);

export const ProductListScreen = lazyScreen(() =>
    import('@screens/product/ProductListScreen/ProductListScreen').then((mod) => ({ default: mod.ProductListScreen }))
);

export const ProductManagementScreen = lazyScreen(() =>
    import('@screens/product/ProductManagementScreen').then((mod) => ({ default: mod.ProductManagementScreen }))
);

export const CategorySelectScreen = lazyScreen(() =>
    import('@screens/filter/FilterScreen').then((mod) => ({ default: mod.CategorySelectScreen }))
);

export const FilterScreen = lazyScreen(() =>
    import('@screens/filter/FilterScreen').then((mod) => ({ default: mod.FilterScreen }))
);

export const CategoriesManagementScreen = lazyScreen(() =>
    import('@screens/categories/ui/CategoriesManagementScreen').then((mod) => ({ default: mod.CategoriesManagementScreen }))
);

export const SupplierScreen = lazyScreen(() =>
    import('@screens/supplier').then((mod) => ({ default: mod.SupplierScreen }))
);

export const UserPublicProfileScreen = lazyScreen(() =>
    import('@screens/user/ui/UserPublicProfileScreen').then((mod) => ({ default: mod.UserPublicProfileScreen }))
);

export const AdminPanelScreen = lazyScreen(() =>
    import('@screens/admin/ui/AdminPanelScreen').then((mod) => ({ default: mod.AdminPanelScreen }))
);

export const AdminProductDetailScreen = lazyScreen(() =>
    import('@screens/admin/ui/AdminProductDetailScreen/ui/AdminProductDetailScreen').then((mod) => ({ default: mod.AdminProductDetailScreen }))
);

export const EmployeeManagementScreen = lazyScreen(() =>
    import('@screens/admin/ui/EmployeeManagementScreen').then((mod) => ({ default: mod.EmployeeManagementScreen }))
);

export const DriverManagementScreen = lazyScreen(() =>
    import('@screens/admin/ui/DriverManagementScreen').then((mod) => ({ default: mod.DriverManagementScreen }))
);

export const StaffApplicationsScreen = lazyScreen(() =>
    import('@screens/admin/ui/StaffApplicationsScreen').then((mod) => ({ default: mod.StaffApplicationsScreen }))
);

export const ProcessingRolesScreen = lazyScreen(() =>
    import('@screens/admin/ui/ProcessingRolesScreen').then((mod) => ({ default: mod.ProcessingRolesScreen }))
);

export const UsersManagementScreen = lazyScreen(() =>
    import('@screens/user/ui/UsersManagementScreen').then((mod) => ({ default: mod.UsersManagementScreen }))
);

export const UserAddScreen = lazyScreen(() =>
    import('@screens/user/ui/UserAddScreen').then((mod) => ({ default: mod.UserAddScreen }))
);

export const DistrictsManagementScreen = lazyScreen(() =>
    import('@screens/district').then((mod) => ({ default: mod.DistrictsManagementScreen }))
);

export const WarehouseStatisticsScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/WarehouseStatisticsScreen').then((mod) => ({ default: mod.WarehouseStatisticsScreen }))
);

export const WarehouseSalesScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/WarehouseSalesScreen').then((mod) => ({ default: mod.WarehouseSalesScreen }))
);

export const WarehouseListScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/WarehouseListScreen').then((mod) => ({ default: mod.WarehouseListScreen }))
);

export const WarehouseSelectionScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/WarehouseSelectionScreen').then((mod) => ({ default: mod.WarehouseSelectionScreen }))
);

export const WarehouseDetailsScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/WarehouseDetailsScreen').then((mod) => ({ default: mod.WarehouseDetailsScreen }))
);

export const TurnoverProductsScreen = lazyScreen(() =>
    import('@screens/warehouse/ui/TurnoverProductsScreen').then((mod) => ({ default: mod.TurnoverProductsScreen }))
);

export const AddProductScreen = lazyScreen(() =>
    import('@screens/product/AddProductScreen').then((mod) => ({ default: mod.AddProductScreen }))
);

export const ChatSearchScreen = lazyScreen(() =>
    import('@/screens/chat/ui/ChatSearchScreen').then((mod) => ({ default: mod.ChatSearchScreen }))
);

export const CreateGroupScreen = lazyScreen(() =>
    import('@/screens/chat/ui/CreateGroupScreen').then((mod) => ({ default: mod.CreateGroupScreen }))
);

export const GroupInfoScreen = lazyScreen(() =>
    import('@/screens/chat/ui/GroupInfoScreen').then((mod) => ({ default: mod.GroupInfoScreen }))
);

export const AddGroupMembersScreen = lazyScreen(() =>
    import('@/screens/chat/ui/AddGroupMembersScreen').then((mod) => ({ default: mod.AddGroupMembersScreen }))
);

export const EditGroupScreen = lazyScreen(() =>
    import('@/screens/chat/ui/EditGroupScreen').then((mod) => ({ default: mod.EditGroupScreen }))
);

export const OrderDetailsClientScreen = lazyScreen(() =>
    import('@screens/order/ui/OrderDetailsClientScreen/ui/OrderDetailsClientScreen').then((mod) => ({ default: mod.OrderDetailsClientScreen }))
);

export const OrderDetailsEmployeeScreen = lazyScreen(() =>
    import('@screens/order/ui/OrderDetailsEmployeeScreen/ui/OrderDetailsEmployeeScreen').then((mod) => ({ default: mod.OrderDetailsEmployeeScreen }))
);

export const StaffOrdersScreen = lazyScreen(() =>
    import('@screens/order/ui/StaffOrdersScreen').then((mod) => ({ default: mod.StaffOrdersScreen }))
);

export const InvoiceListScreen = lazyScreen(() =>
    import('@screens/invoice').then((mod) => ({ default: mod.InvoiceListScreen }))
);

export const InvoiceDetailScreen = lazyScreen(() =>
    import('@screens/invoice').then((mod) => ({ default: mod.InvoiceDetailScreen }))
);

export const StockAlertsScreen = lazyScreen(() =>
    import('@screens/stockAlerts/ui/StockAlertsScreen').then((mod) => ({ default: mod.default }))
);

export const OrderSuccessScreen = lazyScreen(() =>
    import('@screens/order/ui/OrderSuccessScreen').then((mod) => ({ default: mod.OrderSuccessScreen }))
);

export const OrderChoicesListScreen = lazyScreen(() =>
    import('@screens/order/ui/OrderChoicesListScreen').then((mod) => ({ default: mod.OrderChoicesListScreen }))
);

export const PreauthorizationInfoScreen = lazyScreen(() =>
    import('@screens/cart/ui/PreauthorizationInfoScreen/ui/PreauthorizationInfoScreen').then((mod) => ({ default: mod.PreauthorizationInfoScreen }))
);

export const OrderChoiceScreen = lazyScreen(() =>
    import('@screens/order/ui/OrderChoiceScreen').then((mod) => ({ default: mod.OrderChoiceScreen }))
);

export const PaymentScreen = lazyScreen(() =>
    import('@screens/payment').then((mod) => ({ default: mod.PaymentScreen }))
);

export const JoinTeamScreen = lazyScreen(() =>
    import('@screens/profile/ui/JoinTeamScreen').then((mod) => ({ default: mod.JoinTeamScreen }))
);

export const EmployeeRewardsScreen = lazyScreen(() =>
    import('@screens/rewards/ui/EmployeeRewardsScreen/EmployeeRewardsScreen').then((mod) => ({ default: mod.EmployeeRewardsScreen }))
);

export const RewardSettingsScreen = lazyScreen(() =>
    import('@screens/admin/ui/RewardSettingsScreen').then((mod) => ({ default: mod.default }))
);

export const StagnantProductsScreen = lazyScreen(() =>
    import('@screens/product-return').then((mod) => ({ default: mod.StagnantProductsScreen }))
);

export const ProductReturnsScreen = lazyScreen(() =>
    import('@screens/product-return').then((mod) => ({ default: mod.ProductReturnsScreen }))
);

export const ProductReturnDetailScreen = lazyScreen(() =>
    import('@screens/product-return').then((mod) => ({ default: mod.ProductReturnDetailScreen }))
);

export const CreateReturnModal = lazyScreen(() =>
    import('@screens/product-return').then((mod) => ({ default: mod.CreateReturnModal }))
);

// Экраны, которые раньше тянулись статически в AppNavigator — убраны с critical path cold start.
export const MapScreen = lazyScreen(() =>
    import('@screens/map/MapScreen').then((mod) => ({ default: mod.MapScreen }))
);

export const CheckoutScreen = lazyScreen(() =>
    import('@screens/cart/ui/CheckoutScreen/ui/CheckoutScreen').then((mod) => ({ default: mod.CheckoutScreen }))
);

export const GuestCheckoutScreen = lazyScreen(() =>
    import('@screens/cart/ui/GuestCheckoutScreen/ui/GuestCheckoutScreen').then((mod) => ({ default: mod.GuestCheckoutScreen }))
);

export const MyOrdersScreen = lazyScreen(() =>
    import('@screens/order/ui/MyOrdersScreen').then((mod) => ({ default: mod.MyOrdersScreen }))
);

export const ChatRoomScreen = lazyScreen(() =>
    import('@/screens/chat/ui/ChatRoomScreen').then((mod) => ({ default: mod.ChatRoomScreen }))
);

export const AddStopScreen = lazyScreen(() =>
    import('@screens/stop/ui/AddStopScreen').then((mod) => ({ default: mod.AddStopScreen }))
);

export const EditStopScreen = lazyScreen(() =>
    import('@screens/stop/ui/EditStopScreen').then((mod) => ({ default: mod.EditStopScreen }))
);

export const StopsListScreen = lazyScreen(() =>
    import('@screens/stop/ui/StopsListScreen').then((mod) => ({ default: mod.StopsListScreen }))
);

export const NotificationsScreen = lazyScreen(() =>
    import('@screens/notifications').then((mod) => ({ default: mod.NotificationsScreen }))
);

export const FavouritesScreen = lazyScreen(() =>
    import('@screens/favourites').then((mod) => ({ default: mod.FavouritesScreen }))
);

export const SearchResultsScreen = lazyScreen(() =>
    import('@screens/search/ui/SearchResultsScreen').then((mod) => ({ default: mod.SearchResultsScreen }))
);

export const CategoriesScreen = lazyScreen(() =>
    import('@/screens/categories/ui').then((mod) => ({ default: mod.CategoriesScreen }))
);

export const ProductsByCategoryScreen = lazyScreen(() =>
    import('@/screens/categories/ui').then((mod) => ({ default: mod.ProductsByCategoryScreen }))
);

export const OnboardingScreen = lazyScreen(() =>
    import('@/screens/auth/ui/OnboardingScreen').then((mod) => ({ default: mod.OnboardingScreen }))
);

export const PrivacyPolicyScreen = lazyScreen(() =>
    import('@/screens/auth/ui/PrivacyPolicyScreen').then((mod) => ({ default: mod.PrivacyPolicyScreen }))
);

export const MobileIdAuthScreen = lazyScreen(() =>
    import('@/screens/auth/ui/MobileIdAuthScreen').then((mod) => ({ default: mod.MobileIdAuthScreen }))
);
