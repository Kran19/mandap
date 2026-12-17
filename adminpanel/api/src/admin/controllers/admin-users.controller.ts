import { Controller, Get, Param, Patch, Post, Delete, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { AdminPermissionGuard, RequireAdminPermission } from '../../auth/guards/admin-permission.guard.js';
import { AdminPermissions } from '../constants/admin-permissions.js';
import { AdminUsersService } from '../services/admin-users.service.js';
import {
  AdminUserQueryDto,
  AdminCreateUserDto,
  AdminUpdateUserDto,
  AdminExtendUserTrialDto,
  AdminBulkExtendTrialDto,
} from '../dto/admin-users.dto.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';

@Controller('admin/users')
@UseGuards(JwtAuthGuard, AdminPermissionGuard)
export class AdminUsersController {
  constructor(private readonly usersService: AdminUsersService) { }

  @Get()
  @RequireAdminPermission(AdminPermissions.USERS_READ)
  async findAll(@Query() query: AdminUserQueryDto) {
    return this.usersService.findAll(query);
  }

  @Post()
  @RequireAdminPermission(AdminPermissions.USERS_WRITE)
  async createUser(@CurrentUser() actor: any, @Body() dto: AdminCreateUserDto) {
    return this.usersService.createUser(actor.id, dto);
  }

  @Post('bulk-extend-trial')
  @RequireAdminPermission(AdminPermissions.SUBSCRIPTIONS_WRITE)
  async bulkExtendTrial(@CurrentUser() actor: any, @Body() dto: AdminBulkExtendTrialDto) {
    return this.usersService.bulkExtendTrial(actor.id, dto);
  }

  @Get(':id')
  @RequireAdminPermission(AdminPermissions.USERS_READ)
  async findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Post(':id/extend-trial')
  @RequireAdminPermission(AdminPermissions.SUBSCRIPTIONS_WRITE)
  async extendTrial(
    @CurrentUser() actor: any,
    @Param('id') id: string,
    @Body() dto: AdminExtendUserTrialDto,
  ) {
    return this.usersService.extendTrial(actor.id, id, dto);
  }

  @Post(':id/reset-trial-claim')
  @RequireAdminPermission(AdminPermissions.SUBSCRIPTIONS_WRITE)
  async resetTrialClaim(
    @CurrentUser() actor: any,
    @Param('id') id: string,
  ) {
    return this.usersService.resetTrialClaim(actor.id, id);
  }

  @Patch(':id')
  @RequireAdminPermission(AdminPermissions.USERS_WRITE)
  async updateUser(
    @CurrentUser() actor: any,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.usersService.updateUser(actor.id, id, dto);
  }

  @Delete(':id')
  @RequireAdminPermission(AdminPermissions.USERS_WRITE)
  async deleteUser(
    @CurrentUser() actor: any,
    @Param('id') id: string,
  ) {
    return this.usersService.deleteUser(actor.id, id);
  }
}

