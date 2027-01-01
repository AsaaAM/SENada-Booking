import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'theme/app_theme.dart';
import 'providers/auth_provider.dart';
import 'screens/login_screen.dart';
import 'screens/register_screen.dart';
import 'screens/forgot_password_screen.dart';
import 'screens/admin_home_screen.dart';
import 'screens/admin_add_studio_screen.dart';
import 'screens/studio_admin_screen.dart';
import 'screens/main_navigation_screen.dart';
import 'screens/studio_tab.dart';
import 'screens/studio_detail_screen.dart';
import 'screens/schedule_selection_screen.dart';
import 'screens/booking_payment_screen.dart';
import 'screens/booking_success_screen.dart';
import 'screens/json_catalog_screen.dart';
import 'services/notification_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await NotificationService().init();
  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
      ],
      child: const SENadaApp(),
    ),
  );
  WidgetsBinding.instance.addPostFrameCallback((_) {
    NotificationService().requestPermissions();
  });
}

class SENadaApp extends StatelessWidget {
  const SENadaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SENada',
      theme: AppTheme.lightTheme,
      initialRoute: '/',
      routes: {
        '/': (context) => Consumer<AuthProvider>(
              builder: (context, auth, _) {
                if (!auth.isAuthenticated) {
                  return const LoginScreen();
                }
                if (auth.role == 'admin') {
                  return const AdminHomeScreen();
                }
                if (auth.role == 'studio_admin') {
                  return const StudioAdminScreen();
                }
                return const MainNavigationScreen();
              },
            ),
        '/login': (context) => const LoginScreen(),
        '/register': (context) => const RegisterScreen(),
        '/forgot-password': (context) => const ForgotPasswordScreen(),
        '/main': (context) => const MainNavigationScreen(),
        '/studios': (context) => const StudioTab(),
        '/studio-detail': (context) => const StudioDetailScreen(),
        '/schedule-selection': (context) => const ScheduleSelectionScreen(),
        '/booking-payment': (context) => const BookingPaymentScreen(),
        '/booking-success': (context) => const BookingSuccessScreen(),
        '/json-catalog': (context) => const JsonCatalogScreen(),
        '/admin': (context) => const AdminHomeScreen(),
        '/studio-admin': (context) => const StudioAdminScreen(),
        '/admin-studio-form': (context) => const AdminAddStudioScreen(),
      },
    );
  }
}

