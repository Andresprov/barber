from rest_framework import permissions, viewsets

from accounts.models import User
from accounts.permissions import IsAdminRole

from .models import Service
from .serializers import ServiceSerializer


class ServiceViewSet(viewsets.ModelViewSet):
	serializer_class = ServiceSerializer
	queryset = Service.objects.all().order_by('name')

	def get_permissions(self):
		if self.action in ['list', 'retrieve']:
			return [permissions.AllowAny()]
		return [permissions.IsAuthenticated()]

	def get_queryset(self):
		queryset = super().get_queryset()
		user = self.request.user
		if self.action in ['list', 'retrieve'] and not (
			user.is_authenticated and (user.is_staff or getattr(user, 'role', None) in ['admin', User.ROLE_BARBER])
		):
			return queryset.filter(is_active=True)
		if self.action in ['create', 'update', 'partial_update', 'destroy']:
			if not (user.is_staff or user.role in [User.ROLE_ADMIN, User.ROLE_BARBER]):
				self.permission_denied(request=self.request, message='Solo administradores y barberos pueden gestionar servicios.')
		return queryset
