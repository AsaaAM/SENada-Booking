import 'package:flutter/material.dart';
import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:developer' as developer;
import '../services/api_service.dart';

class AuthProvider with ChangeNotifier {
  final ApiService _apiService = ApiService();
  
  bool _isLoading = false;
  bool get isLoading => _isLoading;

  String? _errorMessage;
  String? get errorMessage => _errorMessage;

  String? _token;
  String? _role;
  int? _userId;
  int? _studioId;
  String? _studioName;

  String? get role => _role;
  int? get userId => _userId;
  int? get studioId => _studioId;
  String? get studioName => _studioName;
  bool get isAuthenticated => _token != null;

  AuthProvider() {
    _loadData();
  }

  Future<void> _loadData() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString('token');
    _role = prefs.getString('role');
    _userId = prefs.getInt('userId');
    _studioId = prefs.getInt('studioId');
    _studioName = prefs.getString('studioName');
    notifyListeners();
  }

  Future<bool> login(String email, String password) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();
    try {
      final response = await _apiService.dio.post('/auth/login', data: {
        'email': email.trim(),
        'password': password,
      });

      if (response.statusCode == 200 && response.data['success']) {
        final userObj = response.data['data']['user'];
        _token = response.data['data']['token'];
        _role = userObj['role'];
        _userId = (userObj['id'] as num?)?.toInt();
        _studioId = (userObj['studio_id'] as num?)?.toInt();
        _studioName = userObj['nama_studio']?.toString();

        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', _token!);
        await prefs.setString('role', _role!);
        if (_userId != null) await prefs.setInt('userId', _userId!);
        if (_studioId != null) {
          await prefs.setInt('studioId', _studioId!);
        } else {
          await prefs.remove('studioId');
        }
        if (_studioName != null) {
          await prefs.setString('studioName', _studioName!);
        } else {
          await prefs.remove('studioName');
        }
        
        _isLoading = false;
        notifyListeners();
        return true;
      } else {
        _errorMessage = response.data['message']?.toString() ?? 'Login gagal.';
      }
    } on DioException catch (e) {
      developer.log('Login DioError', error: e);
      if (e.response != null && e.response?.data is Map) {
        _errorMessage = e.response?.data['message']?.toString() ?? 'Login gagal (${e.response?.statusCode}).';
      } else if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.connectionError) {
        _errorMessage = 'Tidak dapat terhubung ke server (${_apiService.dio.options.baseUrl}). Pastikan backend & MySQL aktif.';
      } else {
        _errorMessage = 'Gagal menghubungi server: ${e.message}';
      }
    } catch (e) {
      developer.log('Login error', error: e);
      _errorMessage = 'Terjadi kesalahan: $e';
    }
    _isLoading = false;
    notifyListeners();
    return false;
  }

  Future<bool> register(String namaLengkap, String email, String password, String noHp) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();
    try {
      final response = await _apiService.dio.post('/auth/register', data: {
        'nama_lengkap': namaLengkap.trim(),
        'email': email.trim(),
        'password': password,
        'no_hp': noHp.trim(),
      });

      if (response.statusCode == 201 && response.data['success']) {
        _token = response.data['data']['token'];
        _role = response.data['data']['user']['role'];
        _userId = response.data['data']['user']['id'];

        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', _token!);
        await prefs.setString('role', _role!);
        await prefs.setInt('userId', _userId!);
        
        _isLoading = false;
        notifyListeners();
        return true;
      } else {
        _errorMessage = response.data['message']?.toString() ?? 'Pendaftaran gagal.';
      }
    } on DioException catch (e) {
      developer.log('Register DioError', error: e);
      if (e.response != null && e.response?.data is Map) {
        _errorMessage = e.response?.data['message']?.toString() ?? 'Pendaftaran gagal.';
      } else {
        _errorMessage = 'Tidak dapat terhubung ke server (${_apiService.dio.options.baseUrl}).';
      }
    } catch (e) {
      developer.log('Register error', error: e);
      _errorMessage = 'Terjadi kesalahan: $e';
    }
    _isLoading = false;
    notifyListeners();
    return false;
  }

  Future<void> logout() async {
    _token = null;
    _role = null;
    _userId = null;
    _studioId = null;
    _studioName = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('role');
    await prefs.remove('userId');
    await prefs.remove('studioId');
    await prefs.remove('studioName');
    notifyListeners();
  }
}
