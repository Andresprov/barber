from datetime import datetime, timedelta, time as time_type, date as date_type

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.models import User
from accounts.permissions import IsAdminRole
from services.models import Service

from .models import Appointment
from .serializers import AppointmentReadSerializer, AppointmentWriteSerializer

WORKING_HOURS_START = 9
WORKING_HOURS_END = 21
WORKING_HOURS_START_TIME = time_type(WORKING_HOURS_START, 0)
WORKING_HOURS_END_TIME = time_type(WORKING_HOURS_END, 0)


class AppointmentViewSet(viewsets.ModelViewSet):
	queryset = Appointment.objects.select_related('customer', 'barber', 'service').all()

	def get_serializer_class(self):
		if self.action in ['list', 'retrieve', 'history', 'barber_agenda']:
			return AppointmentReadSerializer
		return AppointmentWriteSerializer

	def get_permissions(self):
		return [permissions.IsAuthenticated()]

	def get_queryset(self):
		queryset = super().get_queryset()
		user = self.request.user
		if user.is_staff or user.role == User.ROLE_ADMIN:
			return queryset
		if user.role == User.ROLE_BARBER:
			return queryset.filter(barber=user)
		return queryset.filter(customer=user)

	def create(self, request, *args, **kwargs):
		serializer = self.get_serializer(data=request.data)
		serializer.is_valid(raise_exception=True)
		appointment = serializer.save()
		response_serializer = AppointmentReadSerializer(appointment, context=self.get_serializer_context())
		return Response(response_serializer.data, status=status.HTTP_201_CREATED)

	def update(self, request, *args, **kwargs):
		partial = kwargs.pop('partial', False)
		instance = self.get_object()
		serializer = self.get_serializer(instance, data=request.data, partial=partial)
		serializer.is_valid(raise_exception=True)
		appointment = serializer.save()
		response_serializer = AppointmentReadSerializer(appointment, context=self.get_serializer_context())
		return Response(response_serializer.data)

	@action(detail=True, methods=['post'])
	def cancel(self, request, pk=None):
		appointment = self.get_object()
		user = request.user
		allowed = user.is_staff or user.role == User.ROLE_ADMIN or user == appointment.customer or user == appointment.barber
		if not allowed:
			return Response({'detail': 'No tienes permiso para cancelar esta cita.'}, status=status.HTTP_403_FORBIDDEN)
		appointment.status = Appointment.STATUS_CANCELLED
		appointment.save(update_fields=['status', 'updated_at'])
		return Response(AppointmentReadSerializer(appointment).data)

	@action(detail=True, methods=['post'])
	def accept(self, request, pk=None):
		appointment = self.get_object()
		user = request.user
		if user.role != User.ROLE_BARBER or user != appointment.barber:
			return Response({'detail': 'Solo el barbero asignado puede aceptar la cita.'}, status=status.HTTP_403_FORBIDDEN)
		if appointment.status != Appointment.STATUS_PENDING:
			return Response({'detail': 'Solo se pueden aceptar citas pendientes.'}, status=status.HTTP_400_BAD_REQUEST)
		appointment.status = Appointment.STATUS_CONFIRMED
		appointment.save(update_fields=['status', 'updated_at'])
		return Response(AppointmentReadSerializer(appointment).data)

	@action(detail=True, methods=['post'])
	def complete(self, request, pk=None):
		appointment = self.get_object()
		user = request.user
		if user.role != User.ROLE_BARBER or user != appointment.barber:
			return Response({'detail': 'Solo el barbero asignado puede completar la cita.'}, status=status.HTTP_403_FORBIDDEN)
		if appointment.status not in [Appointment.STATUS_CONFIRMED, Appointment.STATUS_PENDING]:
			return Response({'detail': 'Solo se pueden completar citas confirmadas o pendientes.'}, status=status.HTTP_400_BAD_REQUEST)
		appointment.status = Appointment.STATUS_COMPLETED
		appointment.save(update_fields=['status', 'updated_at'])
		return Response(AppointmentReadSerializer(appointment).data)

	@action(detail=True, methods=['patch'])
	def reschedule(self, request, pk=None):
		appointment = self.get_object()
		serializer = self.get_serializer(appointment, data=request.data, partial=True)
		serializer.is_valid(raise_exception=True)
		appointment = serializer.save()
		return Response(AppointmentReadSerializer(appointment).data)

	@action(detail=False, methods=['get'])
	def history(self, request):
		customer_id = request.query_params.get('customer_id')
		if request.user.is_staff or request.user.role == User.ROLE_ADMIN:
			queryset = self.get_queryset()
			if customer_id:
				queryset = queryset.filter(customer_id=customer_id)
		else:
			queryset = Appointment.objects.select_related('customer', 'barber', 'service').filter(customer=request.user)
		serializer = AppointmentReadSerializer(queryset.order_by('-appointment_date', '-start_time'), many=True)
		return Response(serializer.data)

	@action(detail=False, methods=['get'], url_path='barber-agenda')
	def barber_agenda(self, request):
		barber_id = request.query_params.get('barber_id')
		date_value = request.query_params.get('date')

		if not date_value:
			return Response({'date': 'El parámetro date es obligatorio.'}, status=status.HTTP_400_BAD_REQUEST)

		if request.user.role == User.ROLE_BARBER and not barber_id:
			barber_id = request.user.id

		if not barber_id:
			return Response({'barber_id': 'El parámetro barber_id es obligatorio.'}, status=status.HTTP_400_BAD_REQUEST)

		if request.user.role == User.ROLE_BARBER and str(request.user.id) != barber_id and not request.user.is_staff:
			return Response({'detail': 'Solo puedes consultar tu propia agenda.'}, status=status.HTTP_403_FORBIDDEN)

		queryset = Appointment.objects.select_related('customer', 'barber', 'service').filter(
			barber_id=barber_id,
			appointment_date=date_value,
		)
		serializer = AppointmentReadSerializer(queryset.order_by('start_time'), many=True)
		return Response(serializer.data)

	@action(detail=False, methods=['get'])
	def availability(self, request):
		barber_id = request.query_params.get('barber_id')
		service_id = request.query_params.get('service_id')
		date_value = request.query_params.get('date')
		time_value = request.query_params.get('start_time')
		exclude_id = request.query_params.get('exclude_appointment_id')

		if not all([barber_id, service_id, date_value, time_value]):
			return Response(
				{'detail': 'barber_id, service_id, date y start_time son obligatorios.'},
				status=status.HTTP_400_BAD_REQUEST,
			)

		barber = get_object_or_404(User, pk=barber_id, role=User.ROLE_BARBER)
		service = get_object_or_404(Service, pk=service_id, is_active=True)

		try:
			appointment_date = datetime.strptime(date_value, '%Y-%m-%d').date()
			start_time_val = datetime.strptime(time_value, '%H:%M').time()
		except ValueError:
			return Response({'detail': 'Formato de fecha u hora inválido.'}, status=status.HTTP_400_BAD_REQUEST)

		now = timezone.localtime(timezone.now())
		today = now.date()
		appointment_datetime = datetime.combine(appointment_date, start_time_val)
		now_datetime = datetime.combine(now.date(), now.time())

		errors = []
		if appointment_date < today:
			errors.append('No puedes agendar citas en fechas pasadas.')
		elif appointment_date == today and appointment_datetime <= now_datetime:
			errors.append('No puedes agendar una cita en una hora que ya pasó.')

		if start_time_val < WORKING_HOURS_START_TIME:
			errors.append(f'La hora de atención es desde las {WORKING_HOURS_START}:00.')
		if start_time_val >= WORKING_HOURS_END_TIME:
			errors.append(f'La hora de atención es hasta las {WORKING_HOURS_END}:00.')

		duration = service.duration_minutes
		start_dt = datetime.combine(appointment_date, start_time_val)
		end_dt = start_dt + timedelta(minutes=duration)
		end_time_val = end_dt.time()

		if end_time_val > WORKING_HOURS_END_TIME:
			errors.append(f'El servicio terminaría después de las {WORKING_HOURS_END}:00. Elige un horario más temprano.')

		busy_queryset = Appointment.objects.filter(
			barber=barber,
			appointment_date=appointment_date,
		).exclude(status__in=[Appointment.STATUS_CANCELLED, Appointment.STATUS_COMPLETED])

		if exclude_id:
			busy_queryset = busy_queryset.exclude(pk=exclude_id)

		conflicting = busy_queryset.filter(
			Q(start_time__lt=end_time_val, end_time__gt=start_time_val)
		).exists()

		available = not conflicting and len(errors) == 0

		response = {
			'available': available,
			'barber_id': barber.id,
			'service_id': service.id,
			'date': appointment_date,
			'start_time': start_time_val,
			'end_time': end_time_val,
			'errors': errors,
			'suggested_barbers': [],
			'suggested_times': [],
		}

		if not available:
			if not errors:
				other_barbers = User.objects.filter(role=User.ROLE_BARBER, is_active=True).exclude(pk=barber.pk)
				for other in other_barbers:
					other_busy = Appointment.objects.filter(
						barber=other,
						appointment_date=appointment_date,
					).exclude(status__in=[Appointment.STATUS_CANCELLED, Appointment.STATUS_COMPLETED])
					if exclude_id:
						other_busy = other_busy.exclude(pk=exclude_id)
					if not other_busy.filter(
						Q(start_time__lt=end_time_val, end_time__gt=start_time_val)
					).exists():
						response['suggested_barbers'].append({
							'id': other.id,
							'full_name': other.get_full_name() or other.username,
						})

			existing = list(busy_queryset.order_by('start_time').values('start_time', 'end_time'))
			day_start_dt = datetime.combine(appointment_date, WORKING_HOURS_START_TIME)
			day_end_dt = datetime.combine(appointment_date, WORKING_HOURS_END_TIME)
			now_limit = max(day_start_dt, now_datetime if appointment_date == today else day_start_dt)
			pointer = now_limit
			seen = set()

			for appt in existing:
				appt_start = datetime.combine(appointment_date, appt['start_time'])
				appt_end = datetime.combine(appointment_date, appt['end_time'])
				gap_start = pointer
				gap_end = appt_start - timedelta(minutes=duration)
				while gap_start <= gap_end:
					candidate_time = gap_start.strftime('%H:%M')
					if candidate_time != time_value and candidate_time not in seen:
						response['suggested_times'].append(candidate_time)
						seen.add(candidate_time)
					gap_start += timedelta(minutes=30)
				pointer = max(pointer, appt_end)

			while pointer <= day_end_dt - timedelta(minutes=duration):
				candidate_time = pointer.strftime('%H:%M')
				if candidate_time != time_value and candidate_time not in seen:
					response['suggested_times'].append(candidate_time)
					seen.add(candidate_time)
				pointer += timedelta(minutes=30)

			response['suggested_times'] = response['suggested_times'][:10]

		return Response(response)
