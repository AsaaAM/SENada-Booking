import 'package:flutter/material.dart';
import 'package:table_calendar/table_calendar.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../services/api_service.dart';

class ScheduleSelectionScreen extends StatefulWidget {
  final Map<String, dynamic>? studio;

  const ScheduleSelectionScreen({super.key, this.studio});

  @override
  State<ScheduleSelectionScreen> createState() => _ScheduleSelectionScreenState();
}

class _ScheduleSelectionScreenState extends State<ScheduleSelectionScreen> {
  DateTime _focusedDay = DateTime.now();
  DateTime? _selectedDay;
  List<String> _selectedTimes = [];

  final ApiService _api = ApiService();
  final NumberFormat _currencyFmt = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp', decimalDigits: 0);
  bool _isLoadingSchedules = false;
  bool _isLoadingRooms = false;
  List<dynamic> _schedules = [];
  List<Map<String, dynamic>> _rooms = [];
  Map<String, dynamic>? _selectedRoom;
  Map<String, dynamic> _studio = {};
  bool _didInit = false;

  final List<String> _timeSlots = [
    '10:00', '11:00', '12:00', '13:00', '14:00', '15:00',
    '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'
  ];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_didInit) {
      _didInit = true;
      final args = ModalRoute.of(context)?.settings.arguments;
      if (widget.studio != null) {
        _studio = Map<String, dynamic>.from(widget.studio!);
      } else if (args is Map) {
        _studio = Map<String, dynamic>.from(args);
      }
      _selectedDay = _focusedDay;
      _initRoomsAndSchedules();
    }
  }

  Future<void> _initRoomsAndSchedules() async {
    final rawRooms = _studio['rooms'];
    if (rawRooms is List && rawRooms.isNotEmpty) {
      _rooms = rawRooms.map((r) => Map<String, dynamic>.from(r)).toList();
      _selectInitialRoom();
      if (_studio['id'] != null) {
        await _fetchSchedules(_selectedDay!);
      }
    } else if (_studio['id'] != null) {
      setState(() => _isLoadingRooms = true);
      try {
        final response = await _api.dio.get('/studios/${_studio['id']}');
        if (response.statusCode == 200 && response.data['success']) {
          final data = Map<String, dynamic>.from(response.data['data']);
          if (mounted) {
            setState(() {
              _studio = data;
              _rooms = ((data['rooms'] as List?) ?? []).map((r) => Map<String, dynamic>.from(r)).toList();
              _isLoadingRooms = false;
            });
            _selectInitialRoom();
          }
        } else {
          if (mounted) setState(() => _isLoadingRooms = false);
        }
      } catch (_) {
        if (mounted) setState(() => _isLoadingRooms = false);
      }
      await _fetchSchedules(_selectedDay!);
    }
  }

  void _selectInitialRoom() {
    if (_rooms.isEmpty) return;
    final available = _rooms.where((r) => r['status'] == 'Tersedia').toList();
    setState(() {
      _selectedRoom = available.isNotEmpty ? available.first : null;
    });
  }

  Future<void> _fetchSchedules(DateTime date) async {
    if (_studio['id'] == null) return;
    setState(() => _isLoadingSchedules = true);
    try {
      final dateStr = DateFormat('yyyy-MM-dd').format(date);
      final queryParams = <String, dynamic>{'tanggal': dateStr};
      if (_selectedRoom != null && _selectedRoom!['id'] != null) {
        queryParams['room_id'] = _selectedRoom!['id'];
      }
      final response = await _api.dio.get('/studios/${_studio['id']}/schedules', queryParameters: queryParams);
      if (response.statusCode == 200 && response.data['success']) {
        if (mounted) {
          setState(() {
            _schedules = response.data['data'] ?? [];
            _isLoadingSchedules = false;
          });
        }
      } else {
        if (mounted) setState(() => _isLoadingSchedules = false);
      }
    } catch (e) {
      if (mounted) setState(() => _isLoadingSchedules = false);
    }
  }

  bool _isSlotPast(String time) {
    final day = _selectedDay ?? _focusedDay;
    final parts = time.split(':');
    final hour = int.tryParse(parts[0]) ?? 0;
    final minute = parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0;
    final slotDateTime = DateTime(day.year, day.month, day.day, hour, minute);
    return !slotDateTime.isAfter(DateTime.now());
  }

  bool _isSlotAvailable(String time) {
    if (_isSlotPast(time)) {
      return false;
    }
    final schedule = _schedules.firstWhere((s) => s['jam_mulai'].toString().startsWith(time), orElse: () => null);
    if (schedule != null && schedule['status'] != 'Tersedia') {
      return false;
    }
    return true;
  }

  void _toggleTimeSlot(String time) {
    setState(() {
      if (_selectedTimes.contains(time)) {
        _selectedTimes.remove(time);
      } else {
        _selectedTimes.add(time);
      }
      _selectedTimes.sort((a, b) => _timeSlots.indexOf(a).compareTo(_timeSlots.indexOf(b)));

      // Validate continuity
      if (_selectedTimes.length > 1) {
        bool isValid = true;
        for (int i = 0; i < _selectedTimes.length - 1; i++) {
          int currentIndex = _timeSlots.indexOf(_selectedTimes[i]);
          int nextIndex = _timeSlots.indexOf(_selectedTimes[i + 1]);
          if (nextIndex - currentIndex != 1) {
            isValid = false;
            break;
          }
        }
        if (!isValid) {
          _selectedTimes = [time];
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Pilihan jam harus berurutan (misal: 10:00 dan 11:00)')),
          );
        }
      }
    });
  }

  void _proceedToPayment() {
    if (_rooms.isNotEmpty && _selectedRoom == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pilih ruangan (room) yang tersedia terlebih dahulu')),
      );
      return;
    }

    if (_selectedDay == null || _selectedTimes.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pilih tanggal dan minimal satu jam jadwal')),
      );
      return;
    }

    if (_selectedTimes.any(_isSlotPast)) {
      setState(() {
        _selectedTimes.removeWhere(_isSlotPast);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Jam yang dipilih sudah lewat. Silakan pilih jam lain yang tersedia.')),
      );
      return;
    }

    final rawPrice = _selectedRoom != null
        ? _selectedRoom!['harga_per_jam']
        : _studio['harga_per_jam'];
    final double harga = double.tryParse(rawPrice.toString()) ?? 0;
    final int durasi = _selectedTimes.length;
    final double totalHarga = harga * durasi;
    final String jamMulai = _selectedTimes.first;

    Navigator.pushNamed(
      context,
      '/booking-payment',
      arguments: {
        'studio': _studio,
        'room': _selectedRoom,
        'tanggalBooking': DateFormat('yyyy-MM-dd').format(_selectedDay!),
        'jamMulai': '$jamMulai:00',
        'durasi': durasi,
        'totalHarga': totalHarga,
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final double activeRoomPrice = double.tryParse(
          (_selectedRoom?['harga_per_jam'] ?? _studio['harga_per_jam'] ?? 0).toString(),
        ) ??
        0;

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        title: const Text('Pilih Room & Jadwal', style: TextStyle(color: AppTheme.textPrimaryColor)),
        backgroundColor: Colors.white,
        elevation: 0,
        iconTheme: const IconThemeData(color: AppTheme.textPrimaryColor),
      ),
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. PILIH RUANGAN (ROOM)
            Container(
              color: Colors.white,
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Pilih Ruangan (Room)', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                      Text(
                        '${_rooms.length} Pilihan Room',
                        style: const TextStyle(fontSize: 12, color: AppTheme.primaryColor, fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (_isLoadingRooms)
                    const Center(child: Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator()))
                  else if (_rooms.isEmpty)
                    const Text('Ruangan default akan dipilih otomatis.', style: TextStyle(fontSize: 12, color: Colors.grey))
                  else
                    SizedBox(
                      height: 118,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: _rooms.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 10),
                        itemBuilder: (ctx, idx) {
                          final r = _rooms[idx];
                          final bool isMaint = r['status'] != 'Tersedia';
                          final bool isSel = _selectedRoom != null && _selectedRoom!['id'] == r['id'];
                          final double rPrice = double.tryParse(r['harga_per_jam'].toString()) ?? 0;

                          return InkWell(
                            onTap: isMaint
                                ? null
                                : () {
                                    setState(() {
                                      _selectedRoom = r;
                                      _selectedTimes.clear();
                                    });
                                    _fetchSchedules(_selectedDay ?? _focusedDay);
                                  },
                            borderRadius: BorderRadius.circular(14),
                            child: Container(
                              width: 195,
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: isMaint
                                    ? Colors.grey.shade200
                                    : (isSel ? AppTheme.primaryColor.withValues(alpha: 0.08) : Colors.white),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: isMaint
                                      ? Colors.grey.shade300
                                      : (isSel ? AppTheme.primaryColor : Colors.grey.shade300),
                                  width: isSel ? 2 : 1,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: isMaint
                                              ? Colors.red.shade100
                                              : (isSel ? AppTheme.primaryColor : Colors.grey.shade100),
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          isMaint ? 'Maintenance' : (r['tipe_room']?.toString() ?? 'Reguler'),
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.bold,
                                            color: isMaint
                                                ? Colors.red.shade800
                                                : (isSel ? Colors.white : Colors.grey.shade700),
                                          ),
                                        ),
                                      ),
                                      if (isSel)
                                        const Icon(Icons.check_circle, size: 18, color: AppTheme.primaryColor),
                                    ],
                                  ),
                                  Text(
                                    r['nama_room']?.toString() ?? 'Room',
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13,
                                      color: isMaint ? Colors.grey.shade600 : AppTheme.textPrimaryColor,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        '${r['kapasitas'] ?? 5} org',
                                        style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                                      ),
                                      Text(
                                        '${_currencyFmt.format(rPrice)}/jam',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 12,
                                          color: isMaint ? Colors.grey : AppTheme.primaryColor,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),

            const SizedBox(height: 12),

            // 2. KALENDER PILIH TANGGAL
            Container(
              color: Colors.white,
              padding: const EdgeInsets.only(bottom: 16),
              child: TableCalendar(
                firstDay: DateTime.now(),
                lastDay: DateTime.now().add(const Duration(days: 30)),
                focusedDay: _focusedDay,
                selectedDayPredicate: (day) => isSameDay(_selectedDay, day),
                onDaySelected: (selectedDay, focusedDay) {
                  setState(() {
                    _selectedDay = selectedDay;
                    _focusedDay = focusedDay;
                    _selectedTimes.clear();
                  });
                  _fetchSchedules(selectedDay);
                },
                calendarStyle: CalendarStyle(
                  selectedDecoration: const BoxDecoration(
                    color: AppTheme.primaryColor,
                    shape: BoxShape.circle,
                  ),
                  todayDecoration: BoxDecoration(
                    color: AppTheme.primaryColor.withValues(alpha: 0.3),
                    shape: BoxShape.circle,
                  ),
                ),
                headerStyle: const HeaderStyle(
                  formatButtonVisible: false,
                  titleCentered: true,
                ),
              ),
            ),
            const SizedBox(height: 24),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Waktu Mulai', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                  if (_selectedRoom != null)
                    Text(
                      _selectedRoom!['nama_room']?.toString() ?? '',
                      style: const TextStyle(fontSize: 12, color: AppTheme.primaryColor, fontWeight: FontWeight.w600),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: _isLoadingSchedules
                  ? const Center(child: CircularProgressIndicator())
                  : Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: _timeSlots.map((time) {
                        final isAvailable = _isSlotAvailable(time);
                        final isSelected = _selectedTimes.contains(time);
                        return InkWell(
                          onTap: isAvailable ? () => _toggleTimeSlot(time) : null,
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            width: 80,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? AppTheme.primaryColor
                                  : (isAvailable ? Colors.white : Colors.grey[300]),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: isSelected
                                    ? AppTheme.primaryColor
                                    : (isAvailable ? Colors.grey[300]! : Colors.grey[400]!),
                              ),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              time,
                              style: TextStyle(
                                color: isSelected
                                    ? Colors.white
                                    : (isAvailable ? AppTheme.textPrimaryColor : Colors.grey[500]),
                                fontWeight: FontWeight.bold,
                                decoration: isAvailable ? null : TextDecoration.lineThrough,
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
            ),
            const SizedBox(height: 24),
            if (_selectedTimes.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppTheme.primaryColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.primaryColor.withValues(alpha: 0.3)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.info_outline, color: AppTheme.primaryColor),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          () {
                            final lastIdx = _timeSlots.indexOf(_selectedTimes.last);
                            final String endTime;
                            if (lastIdx >= 0 && lastIdx + 1 < _timeSlots.length) {
                              endTime = _timeSlots[lastIdx + 1];
                            } else {
                              final lastHour = int.tryParse(_selectedTimes.last.split(':')[0]) ?? 21;
                              endTime = '${(lastHour + 1).toString().padLeft(2, '0')}:00';
                            }
                            final estTotal = _currencyFmt.format(activeRoomPrice * _selectedTimes.length);
                            final roomLabel = _selectedRoom != null ? '${_selectedRoom!['nama_room']}\n' : '';
                            return '${roomLabel}Durasi: ${_selectedTimes.length} Jam (${_selectedTimes.first} - $endTime)\nEstimasi Sewa: $estTotal';
                          }(),
                          style: const TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.bold, height: 1.4),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 110),
          ],
        ),
      ),
      bottomSheet: Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: Colors.white,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.05),
              blurRadius: 10,
              offset: const Offset(0, -4),
            ),
          ],
        ),
        child: ElevatedButton(
          onPressed: _proceedToPayment,
          style: ElevatedButton.styleFrom(
            minimumSize: const Size.fromHeight(50),
          ),
          child: const Text('Lanjut ke Pembayaran'),
        ),
      ),
    );
  }
}
