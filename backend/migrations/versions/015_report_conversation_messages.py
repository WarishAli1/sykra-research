import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "015_report_conversation_messages"
down_revision = "014_report_source_of_truth"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "report_conversation_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("report_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("reports.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_report_conversation_messages_report_id",
                    "report_conversation_messages", ["report_id"])
    op.create_index("ix_report_conv_report_created",
                    "report_conversation_messages", ["report_id", "created_at"])


def downgrade():
    op.drop_index("ix_report_conv_report_created", table_name="report_conversation_messages")
    op.drop_index("ix_report_conversation_messages_report_id", table_name="report_conversation_messages")
    op.drop_table("report_conversation_messages")