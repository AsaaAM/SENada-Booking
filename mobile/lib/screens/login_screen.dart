import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../theme/app_theme.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => LoginScreenState();
}

class LoginScreenState extends State<LoginScreen> {
  // =========================================================================
  // PARAMETER AKUN DEMO:
  // Ubah ke `false` untuk menyembunyikan kotak pilihan Akun Demo di bawah,
  // atau hapus seluruh blok bertanda [MULAI/AKHIR BLOK AKUN DEMO].
  // =========================================================================
  static const bool _showDemoAccounts = true;

  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscureText = true;

  // ===== MULAI BLOK DATA AKUN DEMO (BISA DIHAPUS) =====
  static const List<Map<String, String>> _demoAccounts = [
    {
      'label': 'User (Dimitri)',
      'role': 'User',
      'email': 'thedimitris@email.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Utama',
      'role': 'Super Admin',
      'email': 'admin@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Sonic',
      'role': 'Studio Admin',
      'email': 'admin.sonic@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Echo',
      'role': 'Studio Admin',
      'email': 'admin.echo@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Groove',
      'role': 'Studio Admin',
      'email': 'admin.groove@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Pulse',
      'role': 'Studio Admin',
      'email': 'admin.pulse@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Zyn',
      'role': 'Studio Admin',
      'email': 'admin.zyn@senada.com',
      'password': 'password123',
    },
    {
      'label': 'Admin Rexa',
      'role': 'Studio Admin',
      'email': 'admin.rexa@senada.com',
      'password': 'password123',
    },
  ];

  void _fillDemoAccount(Map<String, String> acc) {
    setState(() {
      _emailController.text = acc['email']!;
      _passwordController.text = acc['password']!;
    });
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Akun demo ${acc['label']} (${acc['email']}) diisi. Klik Masuk.'),
        duration: const Duration(seconds: 2),
        backgroundColor: AppTheme.primaryColor,
      ),
    );
  }

  Widget _buildDemoAccountsSection() {
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.primaryColor.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.primaryColor.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.bolt_rounded, size: 18, color: AppTheme.primaryColor),
              const SizedBox(width: 6),
              const Expanded(
                child: Text(
                  'Pilih Akun Demo (Tap untuk isi otomatis)',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.primaryColor,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: AppTheme.primaryColor,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: const Text(
                  'DEMO',
                  style: TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Colors.white),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _demoAccounts.map((acc) {
              final isSelected = _emailController.text.trim() == acc['email'];
              final role = acc['role']!;
              final Color badgeColor = role == 'Super Admin'
                  ? Colors.deepOrange
                  : (role == 'Studio Admin' ? Colors.teal : AppTheme.primaryColor);
              return InkWell(
                onTap: () => _fillDemoAccount(acc),
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: isSelected ? badgeColor : Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(
                      color: isSelected ? badgeColor : badgeColor.withValues(alpha: 0.35),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        acc['label']!,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: isSelected ? Colors.white : AppTheme.textPrimaryColor,
                        ),
                      ),
                      Text(
                        acc['email']!,
                        style: TextStyle(
                          fontSize: 10,
                          color: isSelected ? Colors.white70 : Colors.grey.shade600,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    );
  }
  // ===== AKHIR BLOK DATA AKUN DEMO (BISA DIHAPUS) =====

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _login() async {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final success = await auth.login(_emailController.text, _passwordController.text);

    if (!mounted) return;

    if (success) {
      if (auth.role == 'admin') {
        Navigator.pushReplacementNamed(context, '/admin');
      } else if (auth.role == 'studio_admin') {
        Navigator.pushReplacementNamed(context, '/studio-admin');
      } else {
        Navigator.pushReplacementNamed(context, '/main');
      }
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(auth.errorMessage ?? 'Login gagal. Periksa kembali email dan password Anda.'),
          backgroundColor: Colors.red.shade700,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isLoading = Provider.of<AuthProvider>(context).isLoading;

    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 40),
              Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: AppTheme.primaryColor,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(Icons.music_note, color: Colors.white),
                  ),
                  const SizedBox(width: 12),
                  Text('SENada', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 24)),
                ],
              ),
              const SizedBox(height: 40),
              Text(
                'Selamat datang\nkembali!',
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 32),
              ),
              const SizedBox(height: 16),
              const Text(
                'Masuk untuk menemukan studio terbaik dan lanjutkan sesi musikmu.',
                style: TextStyle(color: AppTheme.textSecondaryColor, fontSize: 16),
              ),
              const SizedBox(height: 40),
              TextField(
                controller: _emailController,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(
                  labelText: 'Email',
                  hintText: 'nama@email.com',
                  prefixIcon: const Icon(Icons.email_outlined),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _passwordController,
                obscureText: _obscureText,
                decoration: InputDecoration(
                  labelText: 'Kata sandi',
                  prefixIcon: const Icon(Icons.lock_outline),
                  suffixIcon: IconButton(
                    icon: Icon(_obscureText ? Icons.visibility_off : Icons.visibility),
                    onPressed: () => setState(() => _obscureText = !_obscureText),
                  ),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () {
                    Navigator.pushNamed(context, '/forgot-password');
                  },
                  child: const Text('Lupa kata sandi?', style: TextStyle(color: AppTheme.primaryColor)),
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: isLoading ? null : _login,
                child: isLoading
                    ? const CircularProgressIndicator(color: Colors.white)
                    : const Text('Masuk', style: TextStyle(fontSize: 16)),
              ),
              const SizedBox(height: 16),
              const Center(child: Text('atau masuk dengan', style: TextStyle(color: AppTheme.textSecondaryColor))),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () {},
                icon: const Icon(Icons.g_mobiledata, size: 28),
                label: const Text('Lanjutkan dengan Google'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppTheme.textPrimaryColor,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 24),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Text('Belum punya akun? '),
                  TextButton(
                    onPressed: () {
                      Navigator.pushNamed(context, '/register');
                    },
                    child: const Text('Daftar sekarang', style: TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
              // ===== PEMANGGILAN BLOK AKUN DEMO (HAPUS 1 BARIS INI / SET _showDemoAccounts = false) =====
              if (_showDemoAccounts) _buildDemoAccountsSection(),
            ],
          ),
        ),
      ),
    );
  }
}
