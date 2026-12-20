"""Add recurring_bills table for recurring bills and subscriptions tracker."""
from alembic import op
import sqlalchemy as sa

revision = '0008'
down_revision = '0007'

def upgrade():
    op.create_table(
        'recurring_bills',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('user_id', sa.String(36), sa.ForeignKey('users.id'), nullable=False, index=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('kind', sa.String(10), nullable=False, server_default='expense'),
        sa.Column('category_id', sa.String(36), sa.ForeignKey('categories.id'), nullable=False),
        sa.Column('day_of_month', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('notes', sa.String(400), nullable=False, server_default=''),
        sa.Column('active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('last_logged_month', sa.String(7), nullable=True),
    )

def downgrade():
    op.drop_table('recurring_bills')
