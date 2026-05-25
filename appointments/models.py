from datetime import datetime, timedelta, time as time_type

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

WORKING_HOURS_START = 9
WORKING_HOURS_END = 21


class Appointment(models.Model):
	STATUS_PENDING = 'pending'
	STATUS_CONFIRMED = 'confirmed'
	STATUS_SCHEDULED = 'scheduled'
	STATUS_COMPLETED = 'completed'
	STATUS_CANCELLED = 'cancelled'

	STATUS_CHOICES = [
		(STATUS_PENDING, 'Pendiente'),
		(STATUS_CONFIRMED, 'Confirmada'),
		(STATUS_SCHEDULED, 'Programada'),
		(STATUS_COMPLETED, 'Completada'),
		(STATUS_CANCELLED, 'Cancelada'),
	]

	customer = models.ForeignKey(
		settings.AUTH_USER_MODEL,
		on_delete=models.CASCADE,
		related_name='customer_appointments',
	)
	barber = models.ForeignKey(
		settings.AUTH_USER_MODEL,
		on_delete=models.CASCADE,
		related_name='barber_appointments',
	)
	service = models.ForeignKey('services.Service', on_delete=models.PROTECT, related_name='appointments')
	appointment_date = models.DateField()
	start_time = models.TimeField()
	end_time = models.TimeField(blank=True)
	status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
	notes = models.TextField(blank=True)
	total_price = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True)
	created_at = models.DateTimeField(auto_now_add=True)
	updated_at = models.DateTimeField(auto_now=True)

	class Meta:
		ordering = ['appointment_date', 'start_time']

	def __str__(self):
		return (
			f'{self.customer} con {self.barber} '
			f'el {self.appointment_date} a las {self.start_time}'
		)

	def clean(self):
		if self.customer_id and self.customer.role != 'customer':
			raise ValidationError({'customer': 'La cita debe pertenecer a un cliente.'})

		if self.barber_id and self.barber.role != 'barber':
			raise ValidationError({'barber': 'La cita debe asignarse a un barbero.'})

		if self.service_id and not self.service.is_active:
			raise ValidationError({'service': 'El servicio no se encuentra disponible.'})

		if self.appointment_date and self.start_time:
			now = timezone.localtime(timezone.now())
			today = now.date()
			appt_dt = datetime.combine(self.appointment_date, self.start_time)
			now_dt = datetime.combine(now.date(), now.time())

			if self.appointment_date < today:
				raise ValidationError({'appointment_date': 'No puedes agendar citas en fechas pasadas.'})

			if self.appointment_date == today and appt_dt <= now_dt:
				raise ValidationError({'start_time': 'No puedes agendar una cita en una hora que ya pasó.'})

			work_start = time_type(WORKING_HOURS_START, 0)
			work_end = time_type(WORKING_HOURS_END, 0)

			if self.start_time < work_start:
				raise ValidationError({'start_time': f'La hora de atención es desde las {WORKING_HOURS_START}:00.'})

			if self.start_time >= work_end:
				raise ValidationError({'start_time': f'La hora de atención es hasta las {WORKING_HOURS_END}:00.'})

		if self.service_id and self.appointment_date and self.start_time and self.barber_id:
			start_dt = datetime.combine(self.appointment_date, self.start_time)
			end_dt = start_dt + timedelta(minutes=self.service.duration_minutes)
			self.end_time = end_dt.time()

			if self.end_time > time_type(WORKING_HOURS_END, 0):
				raise ValidationError({'start_time': f'El servicio terminaría después de las {WORKING_HOURS_END}:00. Elige un horario más temprano.'})

			overlapping = Appointment.objects.filter(
				barber=self.barber,
				appointment_date=self.appointment_date,
			).exclude(status__in=[self.STATUS_CANCELLED, self.STATUS_COMPLETED])

			if self.pk:
				overlapping = overlapping.exclude(pk=self.pk)

			for existing in overlapping:
				existing_start = datetime.combine(existing.appointment_date, existing.start_time)
				existing_end = datetime.combine(existing.appointment_date, existing.end_time)
				if start_dt < existing_end and end_dt > existing_start:
					raise ValidationError({'start_time': 'El horario no está disponible para este barbero.'})

	def save(self, *args, **kwargs):
		self.full_clean()
		self.total_price = self.service.price
		super().save(*args, **kwargs)
